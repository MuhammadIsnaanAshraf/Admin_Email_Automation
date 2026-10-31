import { useEffect, useState } from 'react'
import PageHeader from '../components/ui/PageHeader.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Modal from '../components/ui/Modal.jsx'
import { ListSkeleton } from '../components/ui/Skeleton.jsx'
import Pagination from '../components/ui/Pagination.jsx'
import { IconSearch, IconBriefcase, IconChevronDown, IconChevronRight, IconAlert } from '../components/Icons.jsx'
import { listAgencies, updateAgency, getAgencyAccounts } from '../lib/api.js'
import './AdminAgencies.css'

/* Agency logins: one email/password account managing several Gmail
   accounts. New agencies wait here as 'pending' until approved. The limit is
   how many Gmail accounts each may attach — lowering it below what's already
   attached keeps those, but blocks adding more.

   Suspending or rejecting only stops the agency login from opening its
   accounts; the accounts themselves (and their scheduled campaigns) keep
   running, since each is a regular user in its own right. */

const FILTERS = [
  { value: 'pending', label: 'Pending' },
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' },
]

const STATUS_BADGE = {
  pending: <Badge tone="warn" dot>Pending</Badge>,
  active: <Badge tone="success" dot>Active</Badge>,
  suspended: <Badge tone="danger" dot>Suspended</Badge>,
  rejected: <Badge tone="neutral" dot>Rejected</Badge>,
}

/* One modal for every review action. mode:
     approve — set status active (and the limit at the same time)
     limit   — change the limit only
     reject / suspend — set status, with an optional note shown to the agency
     reactivate — back to active */
const MODES = {
  approve: { title: 'Approve agency', confirm: 'Approve', status: 'active', limit: true },
  limit: { title: 'Account limit', confirm: 'Save limit', limit: true },
  reject: { title: 'Reject agency', confirm: 'Reject', status: 'rejected', note: true },
  suspend: { title: 'Suspend agency', confirm: 'Suspend', status: 'suspended', note: true },
  reactivate: { title: 'Reactivate agency', confirm: 'Reactivate', status: 'active' },
}

function ReviewModal({ agency, mode, onClose, onDone }) {
  const cfg = MODES[mode]
  const [limit, setLimit] = useState(String(agency.maxSubAccounts))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const limitNum = Number(limit)
  const validLimit = Number.isInteger(limitNum) && limitNum >= 0 && limitNum <= 1000
  const belowUsed = cfg.limit && validLimit && limitNum < agency.memberCount

  const submit = async (e) => {
    e.preventDefault()
    if (cfg.limit && !validLimit) return setError('Enter a whole number from 0 to 1000.')
    setBusy(true)
    setError(null)
    try {
      const patch = {}
      if (cfg.status) patch.status = cfg.status
      if (cfg.limit) patch.maxSubAccounts = limitNum
      if (cfg.note) patch.note = note.trim() || null
      await updateAgency(agency.id, patch)
      onDone()
      onClose()
    } catch (err) {
      setError(err.message || 'Could not update the agency.')
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={cfg.title} subtitle={`${agency.name} · ${agency.email || ''}`}>
      <form className="agy-form" onSubmit={submit}>
        {mode === 'suspend' && (
          <p className="agy-form__hint">
            The agency won’t be able to open or add accounts. Its accounts keep sending
            any campaigns already scheduled.
          </p>
        )}
        {cfg.limit && (
          <label className="agy-field">
            <span>Gmail accounts this agency may attach</span>
            <input
              type="number"
              min={0}
              max={1000}
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              autoFocus
            />
            <small>Currently attached: {agency.memberCount}</small>
          </label>
        )}
        {belowUsed && (
          <p className="agy-form__warn">
            <IconAlert size={14} /> Below what’s already attached. Existing accounts stay; the agency
            can’t add new ones until it’s under the limit.
          </p>
        )}
        {cfg.note && (
          <label className="agy-field">
            <span>Note to the agency (optional)</span>
            <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </label>
        )}
        {error && <p className="agy-form__error">{error}</p>}
        <div className="agy-form__actions">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : cfg.confirm}</Button>
        </div>
      </form>
    </Modal>
  )
}

function AttachedAccounts({ agencyId }) {
  const [accounts, setAccounts] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    getAgencyAccounts(agencyId)
      .then((r) => { if (alive) setAccounts(r.accounts) })
      .catch(() => { if (alive) setError('Could not load accounts.') })
    return () => { alive = false }
  }, [agencyId])

  if (error) return <div className="agy-accounts agy-accounts--muted">{error}</div>
  if (!accounts) return <div className="agy-accounts agy-accounts--muted">Loading…</div>
  if (!accounts.length) return <div className="agy-accounts agy-accounts--muted">No accounts attached yet.</div>

  return (
    <ul className="agy-accounts">
      {accounts.map((a) => (
        <li key={a.id}>
          <span className="agy-accounts__mail">{a.email}</span>
          {a.connection.needsReconnect
            ? <Badge tone="danger">Reconnect needed</Badge>
            : <Badge tone="success">Connected</Badge>}
          <span className="agy-accounts__date">Added {new Date(a.addedAt).toLocaleDateString()}</span>
        </li>
      ))}
    </ul>
  )
}

export default function AdminAgencies() {
  const [agencies, setAgencies] = useState([])
  const [total, setTotal] = useState(0)
  const [pendingCount, setPendingCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('pending')
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState(null)
  const [action, setAction] = useState(null) // { agency, mode }
  const pageSize = 50

  const load = () => {
    setLoading(true)
    listAgencies({ status: filter, search, page, pageSize })
      .then((data) => {
        setAgencies(data.agencies || [])
        setTotal(data.total || 0)
        setPendingCount(data.pendingCount || 0)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }

  useEffect(load, [search, filter, page])

  const actionsFor = (a) => {
    const open = (mode) => () => setAction({ agency: a, mode })
    switch (a.status) {
      case 'pending':
        return (
          <>
            <Button variant="primary" onClick={open('approve')}>Approve</Button>
            <Button variant="ghost" onClick={open('reject')}>Reject</Button>
          </>
        )
      case 'active':
        return (
          <>
            <Button variant="outline" onClick={open('limit')}>Set limit</Button>
            <Button variant="ghost" onClick={open('suspend')}>Suspend</Button>
          </>
        )
      case 'suspended':
        return <Button variant="outline" onClick={open('reactivate')}>Reactivate</Button>
      default:
        return <Button variant="outline" onClick={open('approve')}>Approve</Button>
    }
  }

  return (
    <>
      <PageHeader
        title="Agencies"
        subtitle={pendingCount ? `${pendingCount} waiting for approval` : 'Approve agency logins and set how many Gmail accounts each may manage.'}
        icon={<IconBriefcase size={22} />}
      />

      <div className="agy-toolbar">
        <div className="agy-search">
          <IconSearch size={16} />
          <input
            className="agy-search__input"
            type="text"
            placeholder="Search by agency name…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
          />
        </div>
        <div className="agy-filters">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              className={`agy-filter${filter === f.value ? ' agy-filter--active' : ''}`}
              onClick={() => { setFilter(f.value); setPage(1) }}
            >
              {f.label}{f.value === 'pending' && pendingCount ? ` (${pendingCount})` : ''}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="agy-table"><ListSkeleton items={5} /></div>
      ) : agencies.length === 0 ? (
        <div className="agy-table"><div className="agy-empty">No agencies {filter === 'all' ? 'yet' : `with status “${filter}”`}.</div></div>
      ) : (
        <div className="agy-table">
          <div className="agy-header">
            <span className="agy-cell agy-cell--name">Agency</span>
            <span className="agy-cell agy-cell--status">Status</span>
            <span className="agy-cell agy-cell--usage">Accounts</span>
            <span className="agy-cell agy-cell--date">Signed up</span>
            <span className="agy-cell agy-cell--action" />
          </div>
          {agencies.map((a) => {
            const isOpen = expanded === a.id
            return (
              <div key={a.id} className="agy-rowwrap">
                <div className="agy-row">
                  <button
                    type="button"
                    className="agy-cell agy-cell--name agy-name"
                    onClick={() => setExpanded(isOpen ? null : a.id)}
                    aria-expanded={isOpen}
                  >
                    {isOpen ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
                    <span className="agy-name__text">
                      <span className="agy-name__title">{a.name}</span>
                      <span className="agy-name__mail">{a.email}</span>
                    </span>
                  </button>
                  <div className="agy-cell agy-cell--status">{STATUS_BADGE[a.status]}</div>
                  <div className={`agy-cell agy-cell--usage${a.memberCount >= a.maxSubAccounts ? ' agy-cell--full' : ''}`}>
                    {a.memberCount} / {a.maxSubAccounts}
                  </div>
                  <div className="agy-cell agy-cell--date">{new Date(a.createdAt).toLocaleDateString()}</div>
                  <div className="agy-cell agy-cell--action">{actionsFor(a)}</div>
                </div>
                {isOpen && (
                  <div className="agy-detail">
                    {a.reviewNote && <p className="agy-detail__note">Note: {a.reviewNote}</p>}
                    <AttachedAccounts agencyId={a.id} />
                  </div>
                )}
              </div>
            )
          })}
          <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
        </div>
      )}

      {action && (
        <ReviewModal
          agency={action.agency}
          mode={action.mode}
          onClose={() => setAction(null)}
          onDone={load}
        />
      )}
    </>
  )
}

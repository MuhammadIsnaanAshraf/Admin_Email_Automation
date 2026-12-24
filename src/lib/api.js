import { supabase } from './supabase.js'

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'

async function request(path, options = {}) {
  const { data: { session } } = await supabase.auth.getSession()

  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  }

  if (session?.access_token) {
    headers['Authorization'] = `Bearer ${session.access_token}`
  }

  const res = await fetch(`${API_URL}${path}`, {
    headers,
    ...options,
  })

  const isJson = res.headers.get('content-type')?.includes('application/json')
  const body = isJson ? await res.json().catch(() => null) : null

  if (!res.ok) {
    const err = new Error(body?.error || `Request failed (${res.status})`)
    err.status = res.status
    err.code = body?.error
    throw err
  }
  return body
}

export { request }

// ── Auth ──

export function getMe() {
  return request('/auth/me')
}

/* After a sign-in: is this account an admin? Resolves true / false, and
   throws a readable error when the backend can't be reached — so a server
   that is down is never reported as "this account is not an admin". */
export async function checkAdmin() {
  let me
  try {
    me = await getMe()
  } catch (err) {
    if (err.status === 401 || err.status === 403) return false
    if (!err.status) {
      throw new Error(`Signed in, but the Zenviqo server (${API_URL}) isn't reachable. Make sure the backend is running, then try again.`)
    }
    throw new Error(`Signed in, but the server couldn't load your account (${err.message}). Try again in a moment.`)
  }
  return me?.role === 'admin'
}

export function logout() {
  return request('/auth/logout', { method: 'POST' })
}

// ── Admin — Users ──

export function listUsers({ search = '', sort = 'created_at', dir = 'desc', page = 1, pageSize = 50, signal } = {}) {
  const qs = new URLSearchParams({ sort, dir, page: String(page), pageSize: String(pageSize) })
  if (search) qs.set('search', search)
  return request(`/admin/users?${qs.toString()}`, { signal })
}

export function getUser(id) {
  return request(`/admin/users/${id}`)
}

/* Per-account pacing override. Pass sendGapSeconds: null to clear it and put
   the account back on the platform default. */
export function updateUserSendSettings(id, { sendGapSeconds }) {
  return request(`/admin/users/${id}/send-settings`, {
    method: 'PATCH',
    body: JSON.stringify({ sendGapSeconds }),
  })
}

// ── Admin — System ──

export function getSystemStats() {
  return request('/admin/stats')
}

export function getSystemLogs({ page = 1, pageSize = 50, signal } = {}) {
  const qs = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  return request(`/admin/logs?${qs.toString()}`, { signal })
}

// ── Admin — Templates ──

export function listTemplates({ search = '', sort = 'updated_at', dir = 'desc', page = 1, pageSize = 50, signal } = {}) {
  const qs = new URLSearchParams({ sort, dir, page: String(page), pageSize: String(pageSize) })
  if (search) qs.set('search', search)
  return request(`/admin/templates?${qs.toString()}`, { signal })
}

export function getAdminTemplate(id) {
  return request(`/admin/templates/${id}`)
}

// ── Admin — Lists ──

export function listAdminLists({ search = '', sort = 'created_at', dir = 'desc', page = 1, pageSize = 50, signal } = {}) {
  const qs = new URLSearchParams({ sort, dir, page: String(page), pageSize: String(pageSize) })
  if (search) qs.set('search', search)
  return request(`/admin/lists?${qs.toString()}`, { signal })
}

export function getListRecipients(listId, { filter = 'all', search = '', sort = 'row_number', dir = 'asc', page = 1, pageSize = 50, signal } = {}) {
  const qs = new URLSearchParams({ filter, sort, dir, page: String(page), pageSize: String(pageSize) })
  if (search) qs.set('search', search)
  return request(`/admin/lists/${listId}/recipients?${qs.toString()}`, { signal })
}

// ── Admin — Campaigns ──

export function listAdminCampaigns({ search = '', status = 'all', sort = 'created_at', dir = 'desc', page = 1, pageSize = 50, signal } = {}) {
  const qs = new URLSearchParams({ status, sort, dir, page: String(page), pageSize: String(pageSize) })
  if (search) qs.set('search', search)
  return request(`/admin/campaigns?${qs.toString()}`, { signal })
}

export function getAdminCampaignSends(campaignId, { filter = 'all', search = '', sort = 'scheduled_at', dir = 'asc', page = 1, pageSize = 50, signal } = {}) {
  const qs = new URLSearchParams({ filter, sort, dir, page: String(page), pageSize: String(pageSize) })
  if (search) qs.set('search', search)
  return request(`/admin/campaigns/${campaignId}/sends?${qs.toString()}`, { signal })
}

export function listAllSends({ campaignName = '', userSearch = '', status = 'all', sort = 'scheduled_at', dir = 'desc', page = 1, pageSize = 50, signal } = {}) {
  const qs = new URLSearchParams({ sort, dir, page: String(page), pageSize: String(pageSize) })
  if (campaignName) qs.set('campaignName', campaignName)
  if (userSearch) qs.set('userSearch', userSearch)
  if (status !== 'all') qs.set('status', status)
  return request(`/admin/sends?${qs.toString()}`, { signal })
}

// ── Admin — Subscriptions ──

export function listSubscriptions({ search = '', filter = 'all', sort = 'period_end', dir = 'desc', page = 1, pageSize = 50, signal } = {}) {
  const qs = new URLSearchParams({ filter, sort, dir, page: String(page), pageSize: String(pageSize) })
  if (search) qs.set('search', search)
  return request(`/admin/subscriptions?${qs.toString()}`, { signal })
}

export function getSubscriptionHistory(userId, { page = 1, pageSize = 20, signal } = {}) {
  const qs = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  return request(`/admin/subscriptions/${userId}/history?${qs.toString()}`, { signal })
}

export function activateSubscription(userId, { amount, currency, paymentMethod, note, whatsappNumber }) {
  return request(`/admin/subscriptions/${userId}/activate`, {
    method: 'POST',
    body: JSON.stringify({ amount, currency, paymentMethod, note, whatsappNumber }),
  })
}

/* Grants a one-time free trial. The backend rejects this with a 409 if the
   account has ever had one before, or already has an active subscription. */
export function startTrial(userId, { days, note }) {
  return request(`/admin/subscriptions/${userId}/start-trial`, {
    method: 'POST',
    body: JSON.stringify({ days, note }),
  })
}

// ── Agencies ──
// Agency logins manage several Gmail accounts. New ones start 'pending' until
// approved here; each has its own limit on how many accounts it may attach.

export function listAgencies({ status = 'all', search = '', page = 1, pageSize = 50, signal } = {}) {
  const qs = new URLSearchParams({ status, page: String(page), pageSize: String(pageSize) })
  if (search) qs.set('search', search)
  return request(`/admin/agencies?${qs.toString()}`, { signal })
}

// patch: { status?: 'active'|'rejected'|'suspended'|'pending', maxSubAccounts?: number, note?: string }
export function updateAgency(id, patch) {
  return request(`/admin/agencies/${id}`, { method: 'PATCH', body: JSON.stringify(patch) })
}

export function getAgencyAccounts(id) {
  return request(`/admin/agencies/${id}/accounts`)
}

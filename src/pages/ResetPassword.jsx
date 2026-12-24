import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { checkAdmin } from '../lib/api.js'
import BootLoader from '../components/ui/BootLoader.jsx'
import { IconLogo } from '../components/Icons.jsx'
import './AdminLogin.css'

/* Landing page of the "Set or reset password" email. The link carries a
   one-time code (PKCE): exchanging it signs the admin in, then they pick a
   password. Accounts without the admin role are signed out — this console
   only sets passwords for admins. */
export default function ResetPassword() {
  const navigate = useNavigate()
  const [stage, setStage] = useState('checking') // checking | form | error
  const [error, setError] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    ;(async () => {
      const params = new URLSearchParams(window.location.search)
      const code = params.get('code')
      const linkError = params.get('error_description')
      if (linkError) throw new Error(linkError)
      if (!code) throw new Error('This link is incomplete. Request a new one from the sign-in page.')

      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
      if (exchangeError) {
        throw new Error(
          /verifier|expired|invalid/i.test(exchangeError.message)
            ? 'This link has expired or was opened in a different browser. Request a new one from the sign-in page, in this browser.'
            : exchangeError.message
        )
      }
      // Don't leave the one-time code in the address bar.
      window.history.replaceState(null, '', '/reset-password')

      const admin = await checkAdmin().catch(async (err) => {
        await supabase.auth.signOut()
        throw err
      })
      if (!admin) {
        await supabase.auth.signOut()
        throw new Error('This account does not have admin access.')
      }
      if (alive) setStage('form')
    })().catch((err) => {
      if (!alive) return
      setError(err.message || 'Could not open this link.')
      setStage('error')
    })
    return () => { alive = false }
  }, [])

  const save = async (e) => {
    e.preventDefault()
    setError('')
    if (password.length < 8) return setError('Use at least 8 characters.')
    if (password !== confirm) return setError('The two passwords don’t match.')
    setBusy(true)
    const { error: updateError } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (updateError) return setError(updateError.message)
    navigate('/', { replace: true })
  }

  if (stage === 'checking') return <BootLoader />

  return (
    <div className="al-page">
      <div className="al-card">
        <div className="al-card__logo"><IconLogo size={28} /></div>
        <h1 className="al-card__title">{stage === 'form' ? 'Choose a password' : 'Link not usable'}</h1>
        {stage === 'form' ? (
          <form className="al-form" onSubmit={save}>
            <p className="al-card__desc">From now on you can sign in with your email and this password (Google keeps working too).</p>
            <label className="al-field">
              <span className="al-field__label">New password</span>
              <input className="al-input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
            </label>
            <label className="al-field">
              <span className="al-field__label">Repeat password</span>
              <input className="al-input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} />
            </label>
            {error && <div className="al-msg al-msg--error" role="alert">{error}</div>}
            <button className="al-card__btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
          </form>
        ) : (
          <>
            <div className="al-msg al-msg--error" role="alert">{error}</div>
            <button className="al-card__btn" onClick={() => navigate('/login', { replace: true })}>Back to sign in</button>
          </>
        )}
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { checkAdmin } from '../lib/api.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { IconLogo } from '../components/Icons.jsx'
import './AdminLogin.css'

function buildError(err) {
  if (!err) return null
  if (/invalid login credentials/i.test(err.message || '')) return 'Wrong email or password.'
  if (/email not confirmed/i.test(err.message || '')) return 'This email address is not confirmed yet.'
  return err.message || err.description || 'Authentication failed.'
}

/* Admin sign-in: email + password, or Google.

   Both end on the same Supabase account, and admin access comes from that
   account's app_metadata.role (set server-side), so it doesn't matter which
   way an admin signs in. Anyone without the role is signed straight out.

   An admin who has only ever used Google has no password: "Set or reset
   password" emails a link to /reset-password where they choose one. */
export default function AdminLogin() {
  const { isAuthenticated, isAdmin, loading } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  useEffect(() => {
    if (!loading && isAuthenticated && isAdmin) {
      navigate('/', { replace: true })
    }
  }, [loading, isAuthenticated, isAdmin, navigate])

  const handlePassword = async (e) => {
    e.preventDefault()
    if (busy) return
    setBusy(true); setError(''); setInfo('')
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (signInError) throw signInError
      // Same gate as the Google callback: no admin role → no session here.
      let admin
      try {
        admin = await checkAdmin()
      } catch (err) {
        await supabase.auth.signOut()
        throw err
      }
      if (!admin) {
        await supabase.auth.signOut()
        throw new Error('This account does not have admin access.')
      }
      navigate('/', { replace: true })
    } catch (err) {
      setError(buildError(err))
    } finally {
      setBusy(false)
    }
  }

  const handleReset = async () => {
    setError(''); setInfo('')
    const address = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError('Enter your email address first, then click "Set or reset password".')
      return
    }
    setBusy(true)
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(address, {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    setBusy(false)
    if (resetError) setError(buildError(resetError))
    // Same message whether or not the account exists, so this can't be used
    // to find out which addresses have accounts.
    else setInfo(`If ${address} has an account, a link to set a password is on its way. Open it in this browser.`)
  }

  const handleGoogle = async () => {
    setError(''); setInfo('')
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        scopes: 'openid email profile',
        queryParams: { access_type: 'offline', prompt: 'consent' },
      },
    })
    if (oauthError) setError(buildError(oauthError))
  }

  if (loading) return null

  return (
    <div className="al-page">
      <div className="al-card">
        <div className="al-card__logo"><IconLogo size={28} /></div>
        <h1 className="al-card__title">Admin Console</h1>
        <p className="al-card__desc">Sign in to manage the platform.</p>

        <form className="al-form" onSubmit={handlePassword}>
          <label className="al-field">
            <span className="al-field__label">Email</span>
            <input
              className="al-input"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
              required
            />
          </label>
          <label className="al-field">
            <span className="al-field__label">Password</span>
            <input
              className="al-input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && <div className="al-msg al-msg--error" role="alert">{error}</div>}
          {info && <div className="al-msg al-msg--info">{info}</div>}
          <button className="al-card__btn" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : 'Sign in'}
          </button>
          <button type="button" className="al-link" onClick={handleReset} disabled={busy}>
            Set or reset password
          </button>
        </form>

        <div className="al-divider"><span>or</span></div>

        <button className="al-card__btn al-card__btn--ghost" onClick={handleGoogle} disabled={busy}>
          Sign in with Google
        </button>
        <p className="al-card__note">Only accounts with the admin role can access this console.</p>
      </div>
    </div>
  )
}

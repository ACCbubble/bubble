import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { apiPost } from '../api'
import './landing.css'

export function RegistrationForm({ demo = false }: { demo?: boolean }) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const title = demo ? 'Create an account to join the demo' : 'Create your Bubble account'

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const details = { name: name.trim(), phone: phone.trim(), password }
    try {
      if (demo) {
        const result = await apiPost<{ groupId: number; eventId: number | null }>('/auth/demo-signup', details)
        try {
          if (result.groupId) localStorage.setItem('bubble_groupId', String(result.groupId))
          if (result.eventId) localStorage.setItem('bubble_eventId', String(result.eventId))
          else localStorage.removeItem('bubble_eventId')
        } catch { /* sign-in still succeeds without storage */ }
      } else {
        await apiPost('/auth/register', details)
        try { await apiPost('/auth/login', { phone: details.phone, password }) }
        catch { navigate('/sign-in', { replace: true }); return }
      }
      navigate('/event', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your account. Try again.')
      setBusy(false)
    }
  }

  const Heading = demo ? 'h1' : 'h2'
  return (
    <section className="bubble-landing__registration" id="create-account" aria-labelledby="landing-register">
      <Heading id="landing-register">{title}</Heading>
      <form onSubmit={createAccount}>
        <label>Name<input type="text" name="name" autoComplete="name" value={name} onChange={event => setName(event.target.value)} required /></label>
        <label>Phone<input type="tel" name="phone" autoComplete="tel" value={phone} onChange={event => setPhone(event.target.value)} required /></label>
        <label>Password<input type="password" name="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} required /></label>
        {error && <p role="alert">{error}</p>}
        <button className="bubble-landing__button bubble-landing__button--primary" type="submit" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p>Already have an account? <Link to="/sign-in">Continue to your account</Link></p>
    </section>
  )
}

export function DemoSignupPage({ darkMode }: { darkMode: boolean }) {
  return (
    <main className="bubble-landing bubble-demo-signup" data-mode={darkMode ? 'dark' : 'light'}>
      <RegistrationForm demo />
    </main>
  )
}

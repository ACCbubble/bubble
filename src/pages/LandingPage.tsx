import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { apiPost, getLandingSession } from '../api'
import './landing.css'

export function LandingPage({ darkMode = true }: { darkMode?: boolean }) {
  const [search] = useSearchParams()
  const demo = search.get('join') === 'demo'
  const { hash } = useLocation()
  const navigate = useNavigate()
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const request = new AbortController()
    getLandingSession(request.signal).then(setSignedIn).catch(() => {
      if (!request.signal.aborted) setSignedIn(false)
    })
    return () => request.abort()
  }, [])

  useEffect(() => {
    if (signedIn === false && hash === '#create-account') {
      document.getElementById('create-account')?.scrollIntoView()
    }
  }, [hash, signedIn])

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const details = { name: name.trim(), phone: phone.trim(), password }
    try {
      await apiPost(demo ? '/auth/demo-signup' : '/auth/register', details)
      if (!demo) {
        try {
          await apiPost('/auth/login', { phone: details.phone, password })
        } catch {
          navigate('/sign-in', { replace: true })
          return
        }
      }
      navigate('/event', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your account. Try again.')
      setBusy(false)
    }
  }

  return (
    <div className="bubble-landing" data-mode={darkMode ? 'dark' : 'light'}>
      <header className="bubble-landing__header">
        <div className="bubble-landing__wrap bubble-landing__nav">
          <Link className="bubble-landing__brand" to="/">
            <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
              <path fill="currentColor" d="M12 3a8.5 8.5 0 0 0-8.5 8.5c0 1.55.42 3 1.15 4.25L3.5 21l5.25-1.46A8.5 8.5 0 1 0 12 3Z" />
              <path fill="none" stroke="var(--landing-mark)" strokeLinecap="round" strokeWidth="1.6" d="M8.5 11.5h7" />
            </svg>
            Bubble
          </Link>

        </div>
      </header>

      <main className="bubble-landing__wrap">
        <div className="bubble-landing__intro">
          <div className="bubble-landing__copy">
            <h1>Group chat for making plans</h1>
            <p>Make a plan with friends, take a vote, and keep the details in the same chat.</p>
            <div className="bubble-landing__actions">
              {signedIn === true
                ? <Link className="bubble-landing__button bubble-landing__button--primary" to="/event">Open Chats</Link>
                : signedIn === false
                  ? <a className="bubble-landing__button bubble-landing__button--primary" href="#create-account">Create account</a>
                  : <span role="status" className="bubble-landing__session">Checking your session…</span>}
              {signedIn !== true && <Link className="bubble-landing__button" to="/sign-in">Continue</Link>}
              <Link className="bubble-landing__button" to="/demo">Try the demo</Link>
            </div>
          </div>

          <figure className="bubble-landing__example">
            <figcaption className="bubble-landing__example-heading">
              <strong>Saturday picnic</strong>
              <span>Example chat</span>
            </figcaption>
            <div className="bubble-landing__transcript">
              <div className="bubble-landing__message">
                <span>Sam</span>
                <p>Should we meet by the lake?</p>
              </div>
              <div className="bubble-landing__message bubble-landing__message--reply">
                <span>Me</span>
                <p>Works for me. I’ll bring snacks.</p>
              </div>
              <div className="bubble-landing__poll">
                <span>Poll</span>
                <strong>What time should we meet?</strong>
                <div className="bubble-landing__poll-options">
                  <span>12:00 PM</span>
                  <span>1:00 PM</span>
                </div>
              </div>
            </div>
          </figure>
        </div>

        {signedIn === false && <section className="bubble-landing__registration" id="create-account" aria-labelledby="landing-register">
          <h2 id="landing-register">{demo ? 'Create an account to join the demo' : 'Create your Bubble account'}</h2>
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
        </section>}
        <section className="bubble-landing__features" aria-labelledby="landing-how-it-works">
          <h2 id="landing-how-it-works">How it works</h2>
          <ul>
            <li><h3>Start a chat</h3><p>Create an event and invite your group.</p></li>
            <li><h3>Decide together</h3><p>Reply to a message or use a poll to settle the details.</p></li>
            <li><h3>Check the plan</h3><p>See the time, place, and who’s coming in the Round Table.</p></li>
          </ul>
        </section>
      </main>
      <footer className="bubble-landing__wrap bubble-landing__footer">Bubble</footer>
    </div>
  )
}

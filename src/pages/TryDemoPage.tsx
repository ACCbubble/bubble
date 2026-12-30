import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiPost } from '../api'
import './landing.css'

let starting: Promise<void> | undefined
function startGuest() {
  return starting ??= apiPost<{ groupId: number; eventId: number }>('/auth/guest', { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }).then(result => {
    localStorage.setItem('bubble_groupId', String(result.groupId))
    localStorage.setItem('bubble_eventId', String(result.eventId))
    window.location.replace('/event')
  }).catch(error => { starting = undefined; throw error })
}

export function TryDemoPage({ darkMode }: { darkMode: boolean }) {
  const [error, setError] = useState('')
  function start() {
    setError('')
    startGuest().catch(error => setError(error instanceof Error ? error.message : 'Unable to start the demo.'))
  }
  useEffect(() => { start() }, [])
  return <main className="bubble-landing" data-mode={darkMode ? 'dark' : 'light'} style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
    <section style={{ maxWidth: 400, textAlign: 'center' }}>
      <h1>{error ? "Couldn't start demo" : 'Opening your group chat'}</h1>
      <p role={error ? 'alert' : 'status'}>{error || 'Creating your temporary account…'}</p>
      {error && <div className="bubble-landing__actions" style={{ justifyContent: 'center' }}><button type="button" onClick={start} className="bubble-landing__button">Try again</button><Link className="bubble-landing__button" to="/">Back</Link></div>}
    </section>
  </main>
}

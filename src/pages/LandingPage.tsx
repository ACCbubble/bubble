import { Link } from 'react-router-dom'
import './landing.css'

export function LandingPage({ darkMode = true }: { darkMode?: boolean }) {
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
          <nav aria-label="Main navigation">
            <Link className="bubble-landing__nav-link" to="/sign-in">Sign in</Link>
          </nav>
        </div>
      </header>

      <main className="bubble-landing__wrap">
        <div className="bubble-landing__intro">
          <div className="bubble-landing__copy">
            <h1>Group chat for making plans</h1>
            <p>Make a plan with friends, take a vote, and keep the details in the same chat.</p>
            <div className="bubble-landing__actions">
              <Link className="bubble-landing__button bubble-landing__button--primary" to="/event">Open Bubble</Link>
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

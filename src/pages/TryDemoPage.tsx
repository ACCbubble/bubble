import { useState } from 'react'
import { Link } from 'react-router-dom'
import './landing.css'
import './try-demo.css'

const initialMessages = [
  { name: 'Sam', text: 'Picnic at the lake on Saturday?' },
  { name: 'Jordan', text: 'Should we meet at noon or 1? I can bring drinks.' },
  { name: 'Alex', text: 'I’ll bring a blanket. Count me in!' },
]
const choices = [
  { message: 'I’ll bring snacks!', task: 'Bring snacks' },
  { message: 'I’ll bring plates!', task: 'Bring plates' },
  { message: 'I’ll bring a speaker!', task: 'Bring a speaker' },
]

export function TryDemoPage({ darkMode }: { darkMode: boolean }) {
  const [messages, setMessages] = useState(initialMessages)
  const [vote, setVote] = useState<string | null>(null)
  const [attending, setAttending] = useState(false)
  const [tasks, setTasks] = useState([{ name: 'Bring drinks', done: false }, { name: 'Bring a blanket', done: false }])
  function addMessage(choice: typeof choices[number]) {
    if (tasks.some(task => task.name === choice.task)) return
    setMessages(previous => [...previous, { name: 'You', text: choice.message }])
    setTasks(previous => [...previous, { name: choice.task, done: false }])
  }

  return (
    <div className="bubble-landing bubble-try" data-mode={darkMode ? 'dark' : 'light'}>
      <header className="bubble-landing__header">
        <nav className="bubble-landing__wrap bubble-landing__nav">
          <Link className="bubble-landing__brand" to="/">Bubble</Link>
          <Link className="bubble-landing__button" to="/demo">Open live group</Link>
        </nav>
      </header>
      <main className="bubble-landing__wrap bubble-try__main">
        <h1>Try Bubble</h1>
        <p className="bubble-try__note">Explore a sample group chat and its planning tools. This private preview uses sample messages, not live AI calls; nothing is saved or sent.</p>
        <div className="bubble-try__grid">
          <section className="bubble-landing__example">
            <h2 className="bubble-landing__example-heading">Saturday picnic</h2>
            <div className="bubble-landing__transcript" aria-live="polite">
              {messages.map((message, i) => <div key={i} className={'bubble-landing__message' + (message.name === 'You' ? ' bubble-landing__message--reply' : '')}><span>{message.name}</span><p>{message.text}</p></div>)}
            </div>
            <div className="bubble-try__actions">
              <h3>Send a sample reply</h3>
              {choices.map(choice => <button className="bubble-landing__button" key={choice.task} type="button" disabled={tasks.some(task => task.name === choice.task)} onClick={() => addMessage(choice)}>{choice.message}</button>)}
            </div>
          </section>
          <section className="bubble-landing__example">
            <h2 className="bubble-landing__example-heading">Event planner</h2>
            <div className="bubble-try__planner">
              <div><h3>Poll · What time?</h3>
                <div className="bubble-try__options">
                  {['12:00 PM', '1:00 PM'].map((time, index) => <button key={time} type="button" className={'bubble-landing__button' + (vote === time ? ' bubble-landing__button--primary' : '')} aria-pressed={vote === time} onClick={() => setVote(time)}>{time} · {1 + index + Number(vote === time)} votes</button>)}
                </div>
              </div>
              <div><h3>RSVP · Saturday picnic</h3><button type="button" className={'bubble-landing__button' + (attending ? ' bubble-landing__button--primary' : '')} aria-pressed={attending} onClick={() => setAttending(!attending)}>{attending ? "You're going" : 'Count me in'} · {3 + Number(attending)} going</button></div>
              <div><h3>Checklist</h3><ul className="bubble-try__checklist">{tasks.map(task => <li key={task.name}><label><input type="checkbox" checked={task.done} onChange={() => setTasks(previous => previous.map(item => item.name === task.name ? { ...item, done: !item.done } : item))} /> <span>{task.name}</span></label></li>)}</ul></div>
            </div>
          </section>
        </div>
        <p className="bubble-try__note">Want to try the real chat? <Link to="/demo">Visit the live group demo.</Link></p>
      </main>
    </div>
  )
}

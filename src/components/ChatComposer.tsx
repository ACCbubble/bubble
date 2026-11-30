import { useId, useState, type RefObject } from 'react'
import { replySummary, type ChatMessage, type Person } from '../lib/replies'
import './chat.css'

function typedMention(value: string) {
  const match = /(^|\s)@([\p{L}\p{N}_.-]*)(?=\s|$)/u.exec(value)
  if (!match) return undefined
  return { query: match[2], start: match.index + match[1].length, end: match.index + match[0].length }
}

function withoutMention(value: string, mention: NonNullable<ReturnType<typeof typedMention>>) {
  return `${value.slice(0, mention.start).trimEnd()} ${value.slice(mention.end).trimStart()}`.trim()
}

export function ChatComposer({ inputRef, value, onChange, onSend, disabled, sending, reply, onCancelReply,
  people, peopleError, reloadPeople, recipientId, onRecipient, privateReply, error, placeholder }: {
  inputRef: RefObject<HTMLInputElement | null>; value: string; onChange: (text: string) => void
  onSend: () => void; disabled?: boolean; sending?: boolean
  reply?: ChatMessage; onCancelReply: () => void
  people?: Person[]; peopleError?: boolean; reloadPeople: () => void
  recipientId?: number; onRecipient: (id?: number, draftText?: string) => void; privateReply?: boolean
  error?: string; placeholder?: string
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const id = useId()
  const unresolvedMention = !privateReply && recipientId == null ? typedMention(value) : undefined
  const canChangeAudience = !reply
  const recipient = people?.find(person => person.id === recipientId)
  const visiblePeople = people?.filter(person => person.name.toLowerCase().includes(filter.trim().toLowerCase()))
  const canSend = !disabled && !sending && Boolean(value.trim()) && (!pickerOpen || !canChangeAudience) && !unresolvedMention &&
    (!privateReply || recipientId != null)
  function openPicker(query = '') {
    reloadPeople()
    setFilter(query)
    setPickerOpen(true)
  }
  function closePicker() {
    setPickerOpen(false)
    setFilter('')
    inputRef.current?.focus()
  }
  return (
    <form className="chat-composer" aria-label="Chat composer" onSubmit={event => {
      event.preventDefault()
      if (canSend) onSend()
    }}>
      {reply && (
        <div className="chat-composer-status">
          <span>Replying to {replySummary(reply)}</span>
          <button className="chat-action" type="button" disabled={sending} onClick={onCancelReply}>Cancel reply</button>
        </div>
      )}
      {recipientId != null && (
        <div className="chat-composer-status private" role="status">
          <span>Private to {recipient?.name ?? (reply?.sender.id === recipientId ? reply.sender.name : 'the other participant')}. Only you two can see it.</span>
          {!privateReply && <button className="chat-action" type="button" disabled={sending}
            onClick={() => { onRecipient(undefined); closePicker() }}>Send to everyone instead</button>}
        </div>
      )}
      {unresolvedMention && !pickerOpen && (
        <div className="chat-composer-status private" role="status">
          <span>{canChangeAudience ? 'Choose who should receive this @mention.' : 'Cancel this public reply before sending a private @mention.'}</span>
          {canChangeAudience && <button className="chat-action" type="button" onClick={() => openPicker(unresolvedMention.query)}>Choose recipient</button>}
          <button className="chat-action" type="button" onClick={() => { onChange(withoutMention(value, unresolvedMention)); inputRef.current?.focus() }}>Remove @mention</button>
        </div>
      )}
      {pickerOpen && canChangeAudience && (
        <div className="chat-picker" id={id} onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); closePicker() }
          if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault()
        }}>
          <div className="chat-composer-status"><strong>Send a private message</strong>
            <button className="chat-action" type="button" onClick={closePicker}>Close picker</button>
          </div>
          <input autoFocus className="chat-input" aria-label="Find a group member" value={filter}
            onChange={event => setFilter(event.target.value)} placeholder="Find a group member" />
          {peopleError ? <p>Members couldn’t load. <button type="button" onClick={reloadPeople}>Try again</button></p> :
            !visiblePeople ? <p>Loading members…</p> :
            !visiblePeople.length ? <p>{people?.length ? 'No matching members.' : 'No other members in this group.'}</p> :
            <ul className="chat-picker-list">
              {visiblePeople.map(person => (
                <li key={person.id}>
                  <button type="button" className="chat-pick" onClick={() => { onRecipient(person.id, unresolvedMention ? withoutMention(value, unresolvedMention) : undefined); closePicker() }}>@{person.name}</button>
                </li>
              ))}
            </ul>}
        </div>
      )}
      {error && <p className="chat-error" role="alert">{error}</p>}
      <div className="chat-composer-controls">
        {canChangeAudience && <button type="button" className="chat-mention" aria-label="Private @mention"
          aria-controls={pickerOpen ? id : undefined} aria-expanded={pickerOpen} disabled={disabled || sending}
          onClick={() => { if (pickerOpen) closePicker(); else openPicker(unresolvedMention?.query) }}>@</button>}
        <input className="chat-input" aria-label="Message" autoComplete="off" ref={inputRef}
          placeholder={placeholder || 'Type a message…'} value={value} disabled={disabled || sending}
          onChange={event => {
            const next = event.target.value
            const mention = recipientId == null && !privateReply ? typedMention(next) : undefined
            onChange(next)
            if (canChangeAudience && mention && !unresolvedMention && !pickerOpen) openPicker(mention.query)
          }}
          onKeyDown={event => {
            if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault()
            if (event.key === 'Escape' && pickerOpen) closePicker()
          }} />
        <button type="submit" disabled={!canSend} className="chat-send"
          aria-label={recipientId == null ? 'Send message' : 'Send private message'}>{sending ? 'Sending…' : recipientId == null ? 'Send' : 'Send privately'}</button>
      </div>
    </form>
  )
}

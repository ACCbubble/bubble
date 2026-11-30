import { useState, type ReactNode } from 'react'
import { collapsedText, replySummary, type ChatMessage, type Person } from '../lib/replies'

export function ChatEntry({ message, parent, viewerId, people, onReply, children }: {
  message: ChatMessage; parent?: ChatMessage; viewerId?: number; people: Person[];
  onReply?: () => void; children: ReactNode
}) {
  const [expanded, setExpanded] = useState(false)
  const privateLabel = message.recipientId == null ? '' :
    message.sender.id !== viewerId ? 'Private · to you' :
      `Private · to ${people.find(p => p.id === message.recipientId)?.name ?? 'a group member'}`
  return (
    <article aria-label={`Message from ${message.sender.name}`} data-message-id={message.id} tabIndex={-1} className="chat-entry">
      {privateLabel && <span className="chat-audience">{privateLabel}</span>}
      {message.replyToId != null && <div className="chat-quote">↪ {replySummary(parent)}</div>}
      {message.hidden && !message.isAutoPoll && (
        <button className="chat-collapsed" type="button" aria-expanded={expanded}
          onClick={() => setExpanded(value => !value)}>
          <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>{' '}
          {expanded ? 'Collapse message' : `${message.sender.name}: ${collapsedText(message)}`}
        </button>
      )}
      {(!message.hidden || expanded || message.isAutoPoll) && (
        <>
          {children}
          {onReply && <button className="chat-action" type="button" aria-label={`Reply to ${replySummary(message)}`} onClick={onReply}>Reply</button>}
        </>
      )}
    </article>
  )
}

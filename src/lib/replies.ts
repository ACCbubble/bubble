export interface ChatMessage {
  id: number
  eventId?: number
  conversationId?: number | null
  replyToId?: number | null
  content: string
  createdAt: string
  sender: { id: number; name: string }
  isAutoPoll?: boolean
}

export function canReply(message: ChatMessage) {
  // Older servers omit the field. Migrated legacy rows explicitly have null.
  return Number.isInteger(message.conversationId) && (message.conversationId ?? 0) > 0
}

export function replyParent(message: ChatMessage, index: ReadonlyMap<number, ChatMessage>) {
  const parent = message.replyToId == null ? undefined : index.get(message.replyToId)
  return parent && parent.eventId === message.eventId ? parent : undefined
}

export function replySummary(message?: ChatMessage) {
  if (!message) return 'Original message unavailable'
  const preview = message.isAutoPoll ? 'Poll' : message.content.replace(/\s+/g, ' ').trim()
  return `${message.sender.name}: ${preview.slice(0, 120)}${preview.length > 120 ? '…' : ''}`
}

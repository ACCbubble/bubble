export interface ChatMessage {
  id: number
  eventId?: number
  conversationId?: number | null
  replyToId?: number | null
  recipientId?: number | null
  hidden?: boolean
  hiddenSummary?: string | null
  content: string
  createdAt: string
  sender: { id: number; name: string }
  isAutoPoll?: boolean
}

export interface Person { id: number; name: string }

export function visibleTo(message: ChatMessage, viewerId?: number) {
  // Defense in depth only; the server must authorize privacy.
  return message.recipientId == null || message.recipientId === viewerId || message.sender.id === viewerId
}

export function peerForPrivateMessage(message: ChatMessage, viewerId?: number): number | undefined {
  if (viewerId == null || message.recipientId == null || !visibleTo(message, viewerId)) return undefined
  return message.sender.id === viewerId ? message.recipientId : message.sender.id
}

export function chronological<T extends ChatMessage>(messages: T[]): T[] {
  return [...messages].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id - b.id)
}

export function canReply(message: ChatMessage) {
  return Number.isInteger(message.conversationId) && (message.conversationId ?? 0) > 0
}

export function replyParent(message: ChatMessage, index: ReadonlyMap<number, ChatMessage>) {
  const parent = message.replyToId == null ? undefined : index.get(message.replyToId)
  return parent && parent.eventId === message.eventId ? parent : undefined
}

export function collapsedText(message: ChatMessage) {
  return message.hiddenSummary?.replace(/\s+/g, ' ').trim().slice(0, 160) || 'Message collapsed'
}

export function replySummary(message?: ChatMessage) {
  if (!message) return 'Original message unavailable'
  const preview = message.isAutoPoll ? 'Poll' : message.hidden ? collapsedText(message) : message.content.replace(/\s+/g, ' ').trim()
  return `${message.sender.name}: ${preview.slice(0, 120)}${preview.length > 120 ? '…' : ''}`
}

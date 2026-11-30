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

// Keep visual grouping separate from server conversation/reply routing.
const MESSAGE_GROUP_MS = 2 * 60_000
const MESSAGE_BREAK_MS = 5 * 60_000

export function chatSpacing(message: ChatMessage, previous?: ChatMessage) {
  if (!previous) return { continued: false, timeBreak: false }
  const elapsed = Date.parse(message.createdAt) - Date.parse(previous.createdAt)
  return {
    continued: elapsed >= 0 && elapsed < MESSAGE_GROUP_MS && message.sender.id === previous.sender.id &&
      (message.recipientId ?? null) === (previous.recipientId ?? null) &&
      (message.conversationId ?? null) === (previous.conversationId ?? null) &&
      message.replyToId == null && previous.replyToId == null &&
      !message.hidden && !previous.hidden && !message.isAutoPoll && !previous.isAutoPoll,
    timeBreak: elapsed >= MESSAGE_BREAK_MS,
  }
}

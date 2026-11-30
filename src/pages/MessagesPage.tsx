import { useEffect, useRef, useState } from 'react'
import { apiGet, apiPost } from '../api'
import { ChatComposer } from '../components/ChatComposer'
import { ChatEntry } from '../components/ChatEntry'
import { canReply, chronological, peerForPrivateMessage, replyParent, visibleTo, type ChatMessage } from '../lib/replies'
import { useGroupPeople } from '../lib/useGroupPeople'

interface User { userId: number; name: string }
interface Group { id: number; name: string }
interface Draft { groupId: number; text: string; target?: ChatMessage; recipientId?: number }

export function MessagesPage() {
  const [me, setMe] = useState<User | null>(null)
  const [groups, setGroups] = useState<Group[]>([])
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null)
  const [timeline, setTimeline] = useState<{ groupId: number; messages: ChatMessage[] }>()
  const [newGroupName, setNewGroupName] = useState('')
  const [draft, setDraft] = useState<Draft>()
  const [error, setError] = useState('')
  const [timelineError, setTimelineError] = useState<number>()
  const [sending, setSending] = useState(false)
  const [creating, setCreating] = useState(false)
  const pending = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const timelineRevision = useRef(0)
  const refresh = useRef<() => void>(() => {})
  const groupId = selectedGroup?.id
  const messages = timeline && timeline.groupId === groupId ? timeline.messages : []
  const index = new Map(messages.map(m => [m.id, m]))
  const current = draft?.groupId === groupId ? draft : undefined
  const target = current?.target
  const text = current?.text ?? ''
  const privateReply = target?.recipientId != null
  const recipientId = privateReply && target ? peerForPrivateMessage(target, me?.userId) : current?.recipientId
  const { result: membersResult, reload: reloadPeople } = useGroupPeople(groupId, me?.userId)

  useEffect(() => {
    apiGet<User>('/auth/me').then(setMe).catch(() => setError('Sign in to view your chats'))
    apiGet<Group[]>('/groups').then(setGroups).catch(() => {})
  }, [])

  useEffect(() => {
    if (!groupId || !me) return
    let active = true
    let inFlight = false
    let again = false
    const load = async () => {
      if (inFlight) { again = true; return }
      inFlight = true
      const revision = timelineRevision.current
      try {
        const messages = await apiGet<ChatMessage[]>(`/groups/${groupId}/messages?viewerUserId=${me.userId}`)
        if (active && timelineRevision.current === revision) {
          setTimeline({ groupId, messages: chronological(messages.filter(row => visibleTo(row, me.userId))) })
          setTimelineError(undefined)
        }
      } catch { if (active) setTimelineError(groupId) }
      finally { inFlight = false; if (active && again) { again = false; void load() } }
    }
    refresh.current = () => { void load() }
    const visibility = () => { if (document.visibilityState === 'visible') void load() }
    void load()
    const id = setInterval(visibility, 4000)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      active = false
      clearInterval(id)
      document.removeEventListener('visibilitychange', visibility)
      refresh.current = () => {}
    }
  }, [groupId, me])

  const selectGroup = (group: Group) => {
    setSelectedGroup(group)
    setDraft(undefined)
    setError('')
  }

  const createGroup = async () => {
    if (!newGroupName.trim() || creating) return
    setCreating(true)
    try {
      const g = await apiPost<Group>('/groups', { name: newGroupName.trim() })
      setGroups(prev => [...prev, g])
      setNewGroupName('')
      selectGroup(g)
    } catch { setError('Failed to create group') }
    finally { setCreating(false) }
  }

  const sendMessage = async () => {
    if (!text.trim() || !groupId || !me || pending.current || (privateReply && recipientId == null)) return
    pending.current = true
    setSending(true)
    setError('')
    try {
      const message = await apiPost<ChatMessage>(recipientId == null ? '/messages' : '/messages/private', {
        groupId, senderId: me.userId, content: text.trim(),
        ...(target ? { eventId: target.eventId, replyToId: target.id } : {}),
        ...(recipientId == null ? {} : { recipientId }),
      })
      if (recipientId != null && message.recipientId !== recipientId) {
        throw new Error('The server did not confirm private delivery. Your draft is still here.')
      }
      timelineRevision.current++
      setDraft(undefined)
      setTimeline(prev => prev?.groupId === groupId && !prev.messages.some(m => m.id === message.id) && visibleTo(message, me.userId)
        ? { groupId, messages: chronological([...prev.messages, message]) } : prev)
      refresh.current()
    } catch (err) { setError(err instanceof Error ? err.message : 'Failed to send') }
    finally { setSending(false); pending.current = false }
  }

  return (
    <div className="chat-surface" style={{ maxWidth: 740, margin: '16px auto', padding: '0 12px' }}>
      <h1>Group messages</h1>
      {me && <p>Signed in as {me.name}</p>}
      <label style={{ display: 'block' }}>
        Group{' '}
        <select value={groupId ?? ''} disabled={sending || creating} onChange={event => {
          const group = groups.find(row => row.id === Number(event.target.value))
          if (group) selectGroup(group)
        }}>
          <option disabled value="">Select a group</option>
          {groups.map(group => <option value={group.id} key={group.id}>{group.name}</option>)}
        </select>
      </label>
      <form style={{ display: 'flex', gap: 8, margin: '10px 0' }} onSubmit={event => { event.preventDefault(); void createGroup() }}>
        <input className="chat-input" aria-label="New group name" value={newGroupName} onChange={e => setNewGroupName(e.target.value)} placeholder="New group name" />
        <button type="submit" className="chat-action" disabled={sending || creating || !me}>Create group</button>
      </form>

      {selectedGroup ? (
        <section aria-label={selectedGroup.name} style={{ border: '1px solid var(--chat-border)', borderRadius: 12 }}>
          <h2 style={{ fontSize: 16, margin: '8px 12px' }}>{selectedGroup.name}</h2>
          <div aria-label="Message history" style={{ minHeight: 150, maxHeight: '48dvh', overflowY: 'auto', padding: '6px 12px', display: 'grid', gap: 8 }}>
            {timeline?.groupId !== groupId && (timelineError === groupId
              ? <p role="alert">Couldn't load messages. <button type="button" onClick={() => refresh.current()}>Try again</button></p>
              : <p role="status">Loading messages…</p>)}
            {timeline?.groupId === groupId && !messages.length && <p>No messages yet</p>}
            {messages.map(message => (
              <ChatEntry key={message.id} message={message} parent={replyParent(message, index)}
                viewerId={me?.userId} people={membersResult?.people ?? []}
                onReply={me && message.eventId != null && canReply(message) && !sending ? () => {
                  if (recipientId != null && peerForPrivateMessage(message, me.userId) !== recipientId) {
                    setError('Your draft is private to someone else. Change its audience before replying here.')
                    return
                  }
                  setError('')
                  setDraft({ groupId: selectedGroup.id, target: message, text,
                    recipientId: message.recipientId == null ? recipientId : undefined })
                  input.current?.focus()
                } : undefined}>
                <b>{message.sender.name}</b>: {message.isAutoPoll ? 'Poll' : message.content}
              </ChatEntry>
            ))}
          </div>
          <ChatComposer key={groupId} inputRef={input} value={text} onChange={value => {
            setDraft({ ...current, groupId: selectedGroup.id, text: value })
          }} onSend={sendMessage} disabled={!me} sending={sending} reply={target}
            onCancelReply={() => setDraft(prev => prev ? { ...prev, target: undefined, recipientId } : prev)}
            people={membersResult?.people} peopleError={membersResult?.error} reloadPeople={reloadPeople}
            recipientId={recipientId} privateReply={privateReply}
            onRecipient={(id, draftText) => setDraft({ ...current, groupId: selectedGroup.id, text: draftText ?? text, recipientId: id })}
            error={error} />
        </section>
      ) : error && <p role="alert">{error}</p>}
    </div>
  )
}

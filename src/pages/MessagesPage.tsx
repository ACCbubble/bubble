import { useEffect, useRef, useState } from 'react'
import { apiGet, apiPost } from '../api'
import { canReply, replyParent, replySummary, type ChatMessage } from '../lib/replies'

interface User { userId: number; name: string }
interface Group { id: number; name: string }

export function MessagesPage() {
  const [me, setMe] = useState<User | null>(null)
  const [groups, setGroups] = useState<Group[]>([])
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null)
  const [timeline, setTimeline] = useState<{ groupId: number; messages: ChatMessage[] } | null>(null)
  const [newGroupName, setNewGroupName] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [target, setTarget] = useState<ChatMessage | null>(null)
  const [sending, setSending] = useState(false)
  const pending = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const messages = timeline && timeline.groupId === selectedGroup?.id ? timeline.messages : []
  const index = new Map(messages.map(m => [m.id, m]))

  useEffect(() => {
    apiGet<User>('/auth/me').then(setMe).catch(() => setError('Not logged in'))
    apiGet<Group[]>('/groups').then(setGroups).catch(() => {})
  }, [])

  useEffect(() => {
    if (!selectedGroup) return
    const groupId = selectedGroup.id
    let active = true
    let inFlight = false
    const load = async () => {
      if (inFlight) return
      inFlight = true
      try {
        const messages = await apiGet<ChatMessage[]>(`/groups/${groupId}/messages`)
        if (active) setTimeline({ groupId, messages })
      } catch { /* retain last successful load */ }
      finally { inFlight = false }
    }
    void load()
    const id = setInterval(load, 2000)
    return () => { active = false; clearInterval(id) }
  }, [selectedGroup])

  const selectGroup = (group: Group) => {
    setSelectedGroup(group)
    setTarget(null)
    setText('')
    setError('')
  }

  const createGroup = async () => {
    if (!newGroupName.trim()) return
    try {
      const g = await apiPost<Group>('/groups', { name: newGroupName.trim() })
      setGroups(prev => [...prev, g])
      setNewGroupName('')
      selectGroup(g)
    } catch { setError('Failed to create group') }
  }

  const sendMessage = async () => {
    if (!text.trim() || !selectedGroup || !me || pending.current) return
    const groupId = selectedGroup.id
    pending.current = true
    setSending(true)
    setError('')
    try {
      const message = await apiPost<ChatMessage>('/messages', {
        groupId, senderId: me.userId, content: text.trim(),
        ...(target ? { eventId: target.eventId, replyToId: target.id } : {}),
      })
      setText('')
      setTarget(null)
      setTimeline(prev => prev?.groupId === groupId && !prev.messages.some(m => m.id === message.id)
        ? { groupId, messages: [...prev.messages, message] } : prev)
    } catch (err) { setError(err instanceof Error ? err.message : 'Failed to send') }
    finally { setSending(false); pending.current = false }
  }

  return (
    <div>
      <p>Logged in as: {me ? me.name : '...'}</p>
      {error && <p role="alert">Error: {error}</p>}

      <hr />
      <b>Groups</b>
      <div>
        {groups.map(g => (
          <div key={g.id}>
            <button disabled={sending} onClick={() => selectGroup(g)}>{g.name}{selectedGroup?.id === g.id ? ' (selected)' : ''}</button>
          </div>
        ))}
      </div>
      <input value={newGroupName} onChange={e => setNewGroupName(e.target.value)} placeholder="new group name" />
      <button disabled={sending} onClick={createGroup}>Create group</button>

      <hr />
      {selectedGroup ? (
        <div>
          <b>#{selectedGroup.name}</b>
          <div style={{ height: 300, overflowY: 'scroll', border: '1px solid black' }}>
            {messages.map(m => (
              <div key={m.id}>
                {m.replyToId != null && <small>↪ {replySummary(replyParent(m, index))}<br /></small>}
                <b>{m.sender.name}</b>: {m.isAutoPoll ? 'Poll' : m.content}{' '}
                {me && m.eventId != null && canReply(m) && (
                  <button type="button" disabled={sending} onClick={() => { setTarget(m); input.current?.focus() }}>Reply</button>
                )}
              </div>
            ))}
          </div>
          {target && <div>Replying to {replySummary(target)}{' '}<button type="button" disabled={sending} onClick={() => setTarget(null)}>Cancel reply</button></div>}
          <input
            ref={input}
            value={text}
            disabled={sending}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void sendMessage() }}
            placeholder="type a message"
          />
          <button disabled={!me || sending || !text.trim()} onClick={sendMessage}>Send</button>
        </div>
      ) : (
        <p>Select a group</p>
      )}
    </div>
  )
}

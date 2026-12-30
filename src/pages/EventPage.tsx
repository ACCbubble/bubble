import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { apiGet, apiPost } from '../api'
import { canReply, chatSpacing, chronological, peerForPrivateMessage, replyParent, visibleTo, type ChatMessage } from '../lib/replies'
import { useGroupPeople } from '../lib/useGroupPeople'
import { ChatComposer } from '../components/ChatComposer'
import { ChatEntry } from '../components/ChatEntry'

const API_BASE = import.meta.env.VITE_API_BASE_URL as string

// ─── Types ────────────────────────────────────────────────────────────────────

interface Me { userId: number; name: string; guest?: boolean }
interface Group { id: number; name: string }
export interface Event {
  id: number; groupId: number; name: string
  location: string | null; eventTime: string | null; description: string | null
}
export interface EmojiType { id: number; name: string; emoji: string }
export interface RtEmoji { emojiId: number; score: number; topQuotes: string[] }
export interface RtMember { userId: number; name: string; emojis: RtEmoji[] }
export interface Roundtable {
  members: RtMember[]
  promotedMessages?: { id: number; senderId: number; senderName: string; content: string }[]
}
export interface PollOption { id: number; optionText: string | null; voteCount: number; percentage: number; selectedByViewer: boolean }
export interface Poll { id: number; question: string | null; options: PollOption[]; isActive: boolean; allowsMultiple: boolean; allowsSuggestions: boolean; setupField?: string | null; totalVoters: number; viewerVoteOptionIds: number[] }
export interface Message extends ChatMessage { poll?: Poll }
interface PlannerItem { key: string; label: string; status: 'open' | 'resolved'; value: string | null }
interface PlannerHint { openAtMessageId?: number | null; items?: PlannerItem[] }
interface TimelineState { eventId: number; messages: Message[] }

export type Status = 'coming' | 'not-responded' | 'not-coming'

// ─── Constants ────────────────────────────────────────────────────────────────

export const GRAD = 'linear-gradient(135deg, #86efac 0%, #60a5fa 50%, #c084fc 100%)'

// ─── Theme helper ─────────────────────────────────────────────────────────────
export function th(dark: boolean) {
  return {
    pageBg:      dark ? '#0f172a' : '#f3f4f6',
    panelBg:     dark ? '#1e293b' : '#ffffff',
    panelBg2:    dark ? '#162032' : '#fafafa',
    muted:       dark ? '#334155' : '#f3f4f6',
    border:      dark ? '#334155' : '#e5e7eb',
    text:        dark ? '#f1f5f9' : '#111827',
    textSub:     dark ? '#94a3b8' : '#6b7280',
    textFaint:   dark ? '#64748b' : '#9ca3af',
    msgOtherBg:  dark ? '#334155' : '#f0f0f0',
    msgOtherTxt: dark ? '#f1f5f9' : '#111827',
    inputBg:     dark ? '#0f172a' : '#f3f4f6',
    centerFill1: dark ? '#1e2d45' : '#f8faff',
    centerFill2: dark ? '#162032' : '#eef2ff',
    nameBadge:   dark ? 'rgba(15,23,42,0.75)' : 'rgba(200,210,225,0.65)',
    nameBadgeTxt:dark ? '#94a3b8' : '#4b5563',
    tooltipBg:   dark ? '#0f172a' : '#ffffff',
    tabActiveBg: dark ? '#334155' : '#ffffff',
    tabInactBg:  dark ? 'transparent' : 'transparent',
  }
}

export const MEMBER_COLORS = [
  '#3b82f6', '#10b981', '#f97316', '#8b5cf6',
  '#ef4444', '#0ea5e9', '#f59e0b', '#22c55e',
]

export function memberColor(userId: number) { return MEMBER_COLORS[userId % MEMBER_COLORS.length] }

// ─── SVG Donut Ring ───────────────────────────────────────────────────────────

const SVG_SIZE = 560
const CX = SVG_SIZE / 2, CY = SVG_SIZE / 2
const OUTER = 192, INNER = 137, AVATAR_R = 234

function polar(r: number, deg: number) {
  const rad = (deg - 90) * Math.PI / 180
  return { x: CX + r * Math.cos(rad), y: CY + r * Math.sin(rad) }
}

function slicePath(startDeg: number, endDeg: number) {
  const large = endDeg - startDeg > 180 ? 1 : 0
  const o1 = polar(OUTER, startDeg), o2 = polar(OUTER, endDeg)
  const i1 = polar(INNER, startDeg), i2 = polar(INNER, endDeg)
  return `M ${o1.x} ${o1.y} A ${OUTER} ${OUTER} 0 ${large} 1 ${o2.x} ${o2.y} L ${i2.x} ${i2.y} A ${INNER} ${INNER} 0 ${large} 0 ${i1.x} ${i1.y} Z`
}

export interface HoveredEmoji { memberId: number; emojiId: number }

interface DonutRingProps {
  members: RtMember[]
  emojiMap: Record<number, EmojiType>
  hoveredMember: number | null
  hoveredEmoji: HoveredEmoji | null
  onHover: (id: number | null) => void
  onEmojiHover: (val: HoveredEmoji | null) => void
  darkMode: boolean
}

export function DonutRing({ members, emojiMap, hoveredMember, hoveredEmoji, onHover, onEmojiHover, darkMode }: DonutRingProps) {
  const c = th(darkMode)
  const n = members.length
  const GAP = n > 1 ? 1.0 : 0
  const degPer = 360 / Math.max(n, 1)
  const EMOJI_R = (INNER + OUTER) / 2

  let centerContent: React.ReactNode = (
    <div style={{ fontSize: 17, color: c.textSub, textAlign: 'center' }}>
      {members.length === 0 ? 'No members yet' : 'hover a member'}
    </div>
  )

  if (hoveredMember !== null) {
    const hov = members.find(m => m.userId === hoveredMember) ?? null
    if (hov) {
      centerContent = (
        <>
          <div style={{ fontWeight: 700, fontSize: 19, color: memberColor(hov.userId), overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%', marginBottom: 8 }}>
            {hov.name}
          </div>
          {[...new Set(hov.emojis.flatMap(e => e.topQuotes.slice(0, 1)))].slice(0, 2).map(q => (
            <div key={q} className="ring-center-quote" style={{ fontSize: 16, color: c.textSub, lineHeight: 1.3, marginBottom: 6 }}>
              {q === 'Event Suggester' ? q : `“${q}”`}
            </div>
          ))}
        </>
      )
    }
  }

  if (hoveredEmoji) {
    const m = members.find(m => m.userId === hoveredEmoji.memberId)
    const e = m?.emojis.find(e => e.emojiId === hoveredEmoji.emojiId)
    const et = emojiMap[hoveredEmoji.emojiId]
    if (m && e && et) {
      centerContent = (
        <>
          <div style={{ fontWeight: 700, fontSize: 19, color: memberColor(m.userId), marginBottom: 8 }}>
            {et.emoji} {m.name}
          </div>
          {[...new Set(e.topQuotes)].slice(0, 2).map((q, qi) => (
            <div key={qi} className="ring-center-quote" style={{ fontSize: 16, color: c.textSub, lineHeight: 1.3, marginBottom: 6 }}>
              {q === 'Event Suggester' ? q : `“${q}”`}
            </div>
          ))}
        </>
      )
    }
  }

  return (
    <div className="relative" style={{ width: '100%', maxWidth: SVG_SIZE, maxHeight: '100%', aspectRatio: '1 / 1' }}>
      <svg viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`} width="100%" height="100%" style={{ display: 'block' }}>
        <defs>
          <linearGradient id="ringGrad" x1={CX - OUTER} y1={CY - OUTER} x2={CX + OUTER} y2={CY + OUTER} gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#86efac" />
            <stop offset="50%" stopColor="#60a5fa" />
            <stop offset="100%" stopColor="#c084fc" />
          </linearGradient>
          <radialGradient id="centerGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={c.centerFill1} />
            <stop offset="70%" stopColor={c.centerFill2} />
            <stop offset="100%" stopColor={c.centerFill2} />
          </radialGradient>
          <filter id="sliceShadow" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodOpacity="0.15" />
          </filter>
        </defs>

        <circle cx={CX} cy={CY} r={INNER - 1} fill="url(#centerGrad)" />

        {members.map((m, i) => {
          const start = i * degPer + GAP
          const end = (i + 1) * degPer - GAP
          const isHov = m.userId === hoveredMember
          const midDeg = (start + end) / 2
          const nudge = isHov ? 7 : 0
          const nudgeX = nudge * Math.cos((midDeg - 90) * Math.PI / 180)
          const nudgeY = nudge * Math.sin((midDeg - 90) * Math.PI / 180)
          return (
            <path
              key={m.userId}
              d={slicePath(start, end)}
              fill="url(#ringGrad)"
              opacity={hoveredMember !== null && !isHov ? 0.45 : 1}
              stroke="white"
              strokeWidth={1.5}
              filter="url(#sliceShadow)"
              style={{
                cursor: 'pointer',
                transform: `translate(${nudgeX}px, ${nudgeY}px)`,
                transition: 'opacity 0.2s, transform 0.2s',
              }}
              onMouseEnter={() => onHover(m.userId)}
              onMouseLeave={() => onHover(null)}
            />
          )
        })}

        {members.map((m, i) => {
          const start = i * degPer + GAP
          const end = (i + 1) * degPer - GAP
          const midDeg = (start + end) / 2
          const isHov = m.userId === hoveredMember
          const nudge = isHov ? 7 : 0
          const nudgeX = nudge * Math.cos((midDeg - 90) * Math.PI / 180)
          const nudgeY = nudge * Math.sin((midDeg - 90) * Math.PI / 180)
          const visibleEmojis = m.emojis.filter(e => emojiMap[e.emojiId]).slice(0, 4)
          const count = visibleEmojis.length
          if (count === 0) return null
          return (
            <g
              key={`emojis-${m.userId}`}
              style={{ transform: `translate(${nudgeX}px, ${nudgeY}px)`, transition: 'transform 0.2s' }}
            >
              {visibleEmojis.map((e, ei) => {
                const spreadDeg = count > 1 ? (ei - (count - 1) / 2) * Math.min(10, (end - start) / count) : 0
                const pos = polar(EMOJI_R, midDeg + spreadDeg)
                const et = emojiMap[e.emojiId]
                const isHovEmo = hoveredEmoji?.memberId === m.userId && hoveredEmoji?.emojiId === e.emojiId
                return (
                  <text
                    key={e.emojiId}
                    x={pos.x} y={pos.y}
                    textAnchor="middle" dominantBaseline="central"
                    fontSize={isHovEmo ? 24 : 16}
                    style={{
                      cursor: 'pointer',
                      transition: 'font-size 0.15s',
                      userSelect: 'none',
                      filter: isHovEmo ? 'drop-shadow(0 0 5px rgba(0,0,0,0.3))' : undefined,
                    }}
                    onMouseEnter={ev => { ev.stopPropagation(); onEmojiHover({ memberId: m.userId, emojiId: e.emojiId }) }}
                    onMouseLeave={ev => { ev.stopPropagation(); onEmojiHover(null) }}
                  >
                    {et.emoji}
                  </text>
                )
              })}
            </g>
          )
        })}

        {members.map((m, i) => {
          const midDeg = (i + 0.5) * degPer
          const pos = polar(AVATAR_R, midDeg)
          const color = memberColor(m.userId)
          const isHov = m.userId === hoveredMember
          const MAX_LABEL = 10
          const displayName = m.name.length > MAX_LABEL
            ? m.name.slice(0, MAX_LABEL - 1) + '…'
            : m.name
          const nameW = Math.max(displayName.length * 7 + 18, 36)
          const nameH = 16
          const rawNameX = pos.x - nameW / 2
          const nameX = Math.max(4, Math.min(SVG_SIZE - nameW - 4, rawNameX))
          const nameY = pos.y + 22

          return (
            <g
              key={m.userId}
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => onHover(m.userId)}
              onMouseLeave={() => onHover(null)}
            >
              {isHov && (
                <circle cx={pos.x} cy={pos.y} r={26} fill={color} opacity={0.18} />
              )}
              <circle
                cx={pos.x} cy={pos.y} r={20}
                fill={color}
                stroke="white"
                strokeWidth={isHov ? 3 : 2}
                style={{ transition: 'stroke-width 0.15s' }}
              />
              <text
                x={pos.x} y={pos.y}
                textAnchor="middle" dominantBaseline="central"
                fill="white" fontSize={12} fontWeight={700}
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {m.name[0].toUpperCase()}
              </text>
              <rect
                x={nameX} y={nameY}
                width={nameW} height={nameH}
                rx={8}
                fill={c.nameBadge}
                style={{ pointerEvents: 'none' }}
              />
              <text
                x={nameX + nameW / 2} y={nameY + nameH / 2}
                textAnchor="middle" dominantBaseline="central"
                fill={c.nameBadgeTxt} fontSize={9} fontWeight={600}
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {displayName}
              </text>
            </g>
          )
        })}
        {/* Keep the text in the same coordinate system as the ring. The inscribed
            square stays inside the hole when the SVG is letterboxed or scaled. */}
        <foreignObject x={CX - 90} y={CY - 90} width={180} height={180} pointerEvents="none">
          <div className="ring-center-content">
            {centerContent}
          </div>
        </foreignObject>
      </svg>
    </div>
  )
}

// ─── Event Stats ──────────────────────────────────────────────────────────────

function AvatarBadge({ member, dotColor }: { member: RtMember; dotColor: string }) {
  const [hov, setHov] = useState(false)
  const color = memberColor(member.userId)
  return (
    <div
      style={{ position: 'relative', flexShrink: 0 }}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
    >
      <div style={{
        width: 32, height: 32, borderRadius: '50%',
        background: color,
        border: `2px solid ${dotColor}`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'white', fontSize: 12, fontWeight: 700,
        cursor: 'default', transition: 'transform 0.15s',
        transform: hov ? 'scale(1.15)' : 'scale(1)',
      }}>
        {member.name[0].toUpperCase()}
      </div>
      {hov && (
        <div style={{
          position: 'absolute', bottom: 'calc(100% + 5px)', left: '50%',
          transform: 'translateX(-50%)',
          background: '#1e293b', color: 'white',
          fontSize: 11, fontWeight: 600,
          padding: '3px 8px', borderRadius: 6,
          whiteSpace: 'nowrap', pointerEvents: 'none', zIndex: 30,
        }}>
          {member.name.length > 16 ? member.name.slice(0, 15) + '…' : member.name}
        </div>
      )}
    </div>
  )
}

interface StatItem {
  status: Status
  count: number
  label: string
  dotColor: string
  members: RtMember[]
  tooltipAlign: 'left' | 'center' | 'right'
}

export interface EventStatsProps {
  coming: number
  notResponded: number
  notComing: number
  comingMembers: RtMember[]
  notRespondedMembers: RtMember[]
  notComingMembers: RtMember[]
  hoveredStat: Status | null
  onStatHover: (s: Status | null) => void
  darkMode: boolean
  attendanceNote?: string
}

export function EventStats({
  coming, notResponded, notComing,
  comingMembers, notRespondedMembers, notComingMembers,
  hoveredStat, onStatHover, darkMode, attendanceNote,
}: EventStatsProps) {
  const c = th(darkMode)
  const items: StatItem[] = [
    { status: 'coming',        count: coming,       label: 'Coming',        dotColor: '#4ade80', members: comingMembers,       tooltipAlign: 'left' },
    { status: 'not-responded', count: notResponded, label: 'Not Responded', dotColor: '#fb923c', members: notRespondedMembers, tooltipAlign: 'center' },
    { status: 'not-coming',    count: notComing,    label: 'Not Coming',    dotColor: '#f87171', members: notComingMembers,     tooltipAlign: 'right' },
  ]

  const hovItem = items.find(i => i.status === hoveredStat)

  return (
    <div style={{ position: 'relative' }}>
      {hovItem && hovItem.members.length > 0 && (
        <div style={{
          position: 'absolute',
          bottom: 'calc(100% + 6px)',
          ...(hovItem.tooltipAlign === 'left'   ? { left: 0 } :
              hovItem.tooltipAlign === 'right'  ? { right: 0 } :
              { left: '50%', transform: 'translateX(-50%)' }),
          background: c.tooltipBg,
          border: `1px solid ${c.border}`,
          borderRadius: 14,
          padding: '10px 12px',
          boxShadow: darkMode ? '0 4px 16px rgba(0,0,0,0.4)' : '0 4px 16px rgba(0,0,0,0.10)',
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 6, flexWrap: 'wrap', width: 'max-content', maxWidth: '100%',
        }}>
          {hovItem.members.map(m => (
            <AvatarBadge key={m.userId} member={m} dotColor={hovItem.dotColor} />
          ))}
        </div>
      )}

      <div className="event-stats flex flex-wrap items-center justify-center gap-5 py-2">
        {items.map((item, i) => (
          <>
            {i > 0 && <div key={`sep-${i}`} style={{ width: 1, height: 14, background: '#e5e7eb' }} />}
            <div
              key={item.status}
              className="flex items-center gap-1.5"
              style={{
                cursor: 'default',
                opacity: hoveredStat && hoveredStat !== item.status ? 0.4 : 1,
                transition: 'opacity 0.15s',
              }}
              onMouseEnter={() => onStatHover(item.status)}
              onMouseLeave={() => onStatHover(null)}
            >
              <div className="w-2 h-2 rounded-full" style={{ background: item.dotColor }} />
              <span style={{ fontSize: 14, fontWeight: 600, color: c.text }}>{item.count}</span>
              <span style={{ fontSize: 14, color: c.textSub }}>{item.label}</span>
            </div>
          </>
        ))}
      </div>
      {attendanceNote && <p className="event-attendance-note" style={{ color: c.textSub }}>{attendanceNote}</p>}
    </div>
  )
}

// ─── Event Details ────────────────────────────────────────────────────────────

function decided(items: PlannerItem[], key: string) {
  const item = items.find(item => item.key === key && item.status === 'resolved')
  return item?.value?.trim() || undefined
}

export function EventDetails({ event, darkMode, items = [] }: {
  event: Event | null; darkMode: boolean; items?: PlannerItem[]
}) {
  const c = th(darkMode)
  const formatted = event?.eventTime
    ? new Date(event.eventTime).toLocaleDateString('en-US', {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
        hour: 'numeric', minute: '2-digit',
      })
    : undefined
  const plannerTime = decided(items, 'time')
  const isoTime = plannerTime && /^\d{4}-\d\d-\d\dT/.test(plannerTime) ? new Date(plannerTime) : null
  const timeLabel = isoTime && !Number.isNaN(isoTime.valueOf())
    ? isoTime.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : plannerTime
  const rows: { key: string; icon: string; label: string; value: string | null | undefined; empty: string }[] = [
    { key: 'location', icon: '📍', label: 'Location', value: decided(items, 'location') ?? event?.location, empty: 'Location not decided yet' },
    { key: 'time', icon: '🕐', label: 'Date and time', value: timeLabel ?? formatted, empty: 'Date and time not decided yet' },
    { key: 'description', icon: '📄', label: 'Description', value: decided(items, 'description') ?? event?.description, empty: 'Description not decided yet' },
  ]
  const standard = new Set(['activity', 'time', 'attendance', 'location', 'description'])
  return (
    <div className="event-detail-list" aria-label="Event details" style={{ color: c.text }}>
      {rows.map(row => (
        <div className="event-detail-line" key={row.key}>
          <span aria-hidden="true">{row.icon}</span>
          <div><span className="sr-only">{row.label}: </span>
            {row.value || <span className="event-detail-pending" style={{ color: c.textSub }}>{row.empty}</span>}
          </div>
        </div>
      ))}
      {items.filter(item => !standard.has(item.key)).map(item => (
        <div className="event-detail-line" key={item.key}>
          <span aria-hidden="true">•</span>
          <div><strong>{item.label.replace(/[?:]+$/, '')}: </strong>
            {item.status === 'resolved' ? item.value ?? 'Decided' : <span className="event-detail-pending" style={{ color: c.textSub }}>Not decided yet</span>}
          </div>
        </div>
      ))}
    </div>
  )
}

// ─── Toggle Switch ────────────────────────────────────────────────────────────

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label="Dark mode" onClick={onToggle} style={{
      position: 'relative', width: 36, height: 20, borderRadius: 10,
      background: on ? GRAD : '#cbd5e1',
      border: 'none', cursor: 'pointer', flexShrink: 0,
      transition: 'background 0.2s',
    }}>
      <span style={{
        position: 'absolute', width: 14, height: 14, borderRadius: '50%', background: 'white',
        top: 3, left: on ? 19 : 3,
        boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
        transition: 'left 0.2s',
      }} />
    </button>
  )
}

// ─── Poll Card ────────────────────────────────────────────────────────────────

export function PollCard({ poll: initialPoll, meId, darkMode, onPollChange }: { poll: Poll; meId: number | null; darkMode: boolean; onPollChange?: () => void }) {
  const c = th(darkMode)
  const [poll, setPoll] = useState(initialPoll)
  const [voting, setVoting] = useState(false)
  const [suggestion, setSuggestion] = useState('')
  const [suggesting, setSuggesting] = useState(false)
  const [pollError, setPollError] = useState('')

  // Sync when parent patches poll via WebSocket update
  useEffect(() => { setPoll(initialPoll) }, [initialPoll])

  const hasVoted = meId !== null && poll.viewerVoteOptionIds.length > 0
  const options = poll.setupField === 'eventTime'
    ? [...poll.options].sort((a, b) => (Date.parse(a.optionText ?? '') || 0) - (Date.parse(b.optionText ?? '') || 0))
    : poll.options

  const handleVote = async (optionId: number) => {
    if (!meId || !poll.isActive || voting) return
    setVoting(true)
    setPollError('')
    try {
      const result = await apiPost<{ poll: Poll }>(`/polls/${poll.id}/votes`, { userId: meId, optionId })
      if (result.poll) setPoll(result.poll)
      onPollChange?.()
    } catch (err) { setPollError(err instanceof Error ? err.message : 'Vote could not be saved.') }
    setVoting(false)
  }

  const handleSuggest = async () => {
    if (!meId || !suggestion.trim() || suggesting) return
    setSuggesting(true)
    setPollError('')
    try {
      const result = await apiPost<{ poll: Poll }>(`/polls/${poll.id}/suggestions`, {
        userId: meId,
        optionText: poll.setupField === 'eventTime' ? new Date(suggestion).toISOString() : suggestion.trim(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
      if (result.poll) setPoll(result.poll)
      onPollChange?.()
      setSuggestion('')
    } catch (err) { setPollError(err instanceof Error ? err.message : 'Suggestion could not be saved.') }
    setSuggesting(false)
  }

  return (
    <div style={{
      background: darkMode ? '#1e293b' : '#ffffff',
      border: `1px solid ${c.border}`,
      borderRadius: 14,
      padding: '12px 14px',
      minWidth: 220,
      maxWidth: 320,
    }}>
      <p style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 600, color: c.text, lineHeight: 1.4 }}>
        {poll.question}
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
        {options.map(opt => {
          const selected = poll.viewerVoteOptionIds.includes(opt.id)
          return (
            <div
              key={opt.id}
              onClick={() => handleVote(opt.id)}
              style={{
                position: 'relative',
                cursor: poll.isActive && meId ? 'pointer' : 'default',
                borderRadius: 8,
                overflow: 'hidden',
                border: selected ? '1.5px solid #60a5fa' : `1px solid ${c.border}`,
                background: darkMode ? '#0f172a' : '#f8faff',
              }}
            >
              <div style={{
                position: 'absolute', top: 0, left: 0, bottom: 0,
                width: `${opt.percentage}%`,
                background: selected ? 'rgba(96,165,250,0.25)' : 'rgba(134,239,172,0.15)',
                transition: 'width 0.4s ease',
                pointerEvents: 'none',
              }} />
              <div style={{
                position: 'relative',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '7px 10px', fontSize: 13,
              }}>
                <span style={{ fontWeight: selected ? 600 : 400, color: c.text }}>{poll.setupField === 'eventTime' && opt.optionText && /^\d{4}-\d{2}-\d{2}T/.test(opt.optionText) && !Number.isNaN(Date.parse(opt.optionText))
                    ? new Date(opt.optionText).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
                    : opt.optionText}</span>
                <span style={{ fontSize: 11, color: c.textSub, whiteSpace: 'nowrap' }}>
                  {hasVoted ? `${opt.percentage}%` : opt.voteCount > 0 ? `${opt.voteCount}` : ''}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      {poll.allowsSuggestions && poll.isActive && meId && (
        <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
          <input
            type={poll.setupField === 'eventTime' ? 'datetime-local' : 'text'}
            aria-label={poll.setupField === 'eventTime' ? 'Suggest a date and time' : 'Suggest an option'}
            value={suggestion}
            onChange={e => setSuggestion(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSuggest()}
            placeholder="Add your own..."
            style={{
              flex: 1, fontSize: 12, padding: '6px 10px',
              borderRadius: 8, border: `1px solid ${c.border}`,
              background: c.inputBg, color: c.text, outline: 'none',
            }}
          />
          <button
            aria-label="Add suggestion"
            onClick={handleSuggest}
            disabled={suggesting || !suggestion.trim()}
            style={{
              fontSize: 12, padding: '6px 10px', borderRadius: 8,
              border: 'none', background: GRAD, color: 'white',
              cursor: suggesting || !suggestion.trim() ? 'not-allowed' : 'pointer',
              opacity: suggesting || !suggestion.trim() ? 0.5 : 1,
            }}
          >
            +
          </button>
        </div>
      )}

      {pollError && <p role="alert" style={{ fontSize: 12, color: c.text }}>{pollError}</p>}
      <p style={{ margin: '8px 0 0', fontSize: 11, color: c.textFaint }}>
        {poll.totalVoters} {poll.totalVoters === 1 ? 'vote' : 'votes'} · {poll.isActive ? 'open' : 'closed'}
        {poll.allowsSuggestions && ' · suggestions on'}
      </p>
    </div>
  )
}

// ─── Message Item (iOS-style bubbles) ─────────────────────────────────────────

export interface MessageItemProps {
  msg: Message
  meId: number | null
  compact?: boolean
  continued?: boolean
  showTime?: boolean
  onPollChange?: () => void
  darkMode: boolean
}

export function MessageItem({ msg, meId, compact = false, continued = false, showTime = true, darkMode, onPollChange }: MessageItemProps) {
  const c = th(darkMode)
  const isMe = msg.sender.id === meId
  const color = memberColor(msg.sender.id)
  const time = new Date(msg.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const fontSize = compact ? 12 : 15

  // Auto-poll messages render as poll cards
  if (msg.isAutoPoll && msg.poll && !compact) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4, marginLeft: 36 }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: c.textFaint }}>Poll</span>
        <PollCard poll={msg.poll} meId={meId} darkMode={darkMode} onPollChange={onPollChange} />
        <span style={{ fontSize: 10, color: c.textFaint }}>{time}</span>
      </div>
    )
  }

  if (isMe) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
        <div style={{
          background: GRAD, color: 'white',
          borderRadius: compact ? '14px 14px 3px 14px' : '18px 18px 4px 18px',
          padding: compact ? '5px 11px' : '9px 15px',
          maxWidth: '78%',
          fontSize, lineHeight: 1.4, wordBreak: 'break-word',
          boxShadow: '0 1px 3px rgba(96,165,250,0.20)',
        }}>
          {msg.content}
        </div>
        {showTime && <span style={{ fontSize: 10, color: c.textFaint, marginRight: 4 }}>{time}</span>}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
      {!compact && !continued && (
        <span style={{ fontSize: 11, fontWeight: 600, color, marginLeft: compact ? 0 : 40 }}>
          {msg.sender.name}
        </span>
      )}
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
        {!compact && (
          <div aria-hidden="true" style={{
            flexShrink: 0, width: 28, height: 28, borderRadius: '50%', visibility: continued ? 'hidden' : undefined,
            background: color, display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'white', fontSize: 11, fontWeight: 700,
          }}>
            {msg.sender.name[0].toUpperCase()}
          </div>
        )}
        <div style={{
          background: c.msgOtherBg, color: c.msgOtherTxt,
          borderRadius: compact ? '14px 14px 14px 3px' : '4px 18px 18px 18px',
          padding: compact ? '5px 11px' : '9px 15px',
          maxWidth: '78%',
          fontSize, lineHeight: 1.4, wordBreak: 'break-word',
        }}>
          {compact && <span style={{ fontWeight: 600, color, fontSize: 11, display: 'block', marginBottom: 2 }}>{msg.sender.name}</span>}
          {msg.content}
        </div>
      </div>
      {showTime && <span style={{ fontSize: 10, color: c.textFaint, marginLeft: compact ? 0 : 40 }}>{time}</span>}
    </div>
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function getMemberStatus(
  member: RtMember,
  comingEmojiId: number | null,
  notComingEmojiId: number | null,
  maybeEmojiId: number | null,
): Status {
  const comingScore    = comingEmojiId    ? (member.emojis.find(e => e.emojiId === comingEmojiId)?.score    ?? 0) : 0
  const notComingScore = notComingEmojiId ? (member.emojis.find(e => e.emojiId === notComingEmojiId)?.score ?? 0) : 0
  const maybeScore     = maybeEmojiId     ? (member.emojis.find(e => e.emojiId === maybeEmojiId)?.score     ?? 0) : 0

  const hasSignal = comingScore >= 0.4 || notComingScore >= 0.4 || maybeScore >= 0.4
  if (!hasSignal) return 'not-responded'

  if (notComingScore >= comingScore && notComingScore >= maybeScore) return 'not-coming'
  if (comingScore >= notComingScore && comingScore >= maybeScore)    return 'coming'
  return 'not-responded'
}

// ─── Invite Panel ─────────────────────────────────────────────────────────────

function InvitePanel({ groupId, darkMode, onClose, onInvited }: {
  groupId: number; darkMode: boolean; onClose: () => void; onInvited: () => void
}) {
  const c = th(darkMode)
  const [phone, setPhone] = useState('')
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setStatus(null)
    try {
      const res = await apiPost<{ user: { name: string } }>(`/groups/${groupId}/invite`, { phone })
      setStatus({ ok: true, msg: `${res.user.name} added to group!` })
      setPhone('')
      onInvited()
    } catch (err) {
      setStatus({ ok: false, msg: err instanceof Error ? err.message : 'Failed to add user' })
    }
    setLoading(false)
  }

  return (
    <div className="event-invite-panel" style={{
      position: 'absolute', top: 'calc(100% + 8px)', left: 0,
      background: c.panelBg, border: `1px solid ${c.border}`,
      borderRadius: 14, padding: '16px',
      boxShadow: darkMode ? '0 8px 28px rgba(0,0,0,0.4)' : '0 8px 28px rgba(0,0,0,0.12)',
      width: 240, zIndex: 50,
    }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: c.text, marginBottom: 10 }}>Add member by phone</div>
      <form onSubmit={handleInvite} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <input
          type="tel"
          placeholder="Phone number"
          value={phone}
          onChange={e => setPhone(e.target.value)}
          required
          style={{ borderRadius: 8, border: `1.5px solid ${c.border}`, padding: '7px 10px', fontSize: 13, color: c.text, background: c.inputBg, outline: 'none' }}
        />
        {status && (
          <p style={{ margin: 0, fontSize: 12, color: status.ok ? '#10b981' : '#ef4444', fontWeight: 600 }}>
            {status.msg}
          </p>
        )}
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="submit" disabled={loading} style={{
            flex: 1, background: GRAD, color: 'white', border: 'none', borderRadius: 8,
            padding: '7px 0', fontSize: 13, fontWeight: 600,
            cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.7 : 1,
          }}>
            {loading ? '…' : 'Add'}
          </button>
          <button type="button" onClick={onClose} style={{
            background: 'transparent', border: `1px solid ${c.border}`,
            borderRadius: 8, padding: '7px 12px', fontSize: 13, color: c.textSub, cursor: 'pointer',
          }}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export function EventPage({ darkMode, onToggleTheme }: { darkMode: boolean; onToggleTheme: () => void }) {
  const [me, setMe] = useState<Me | null>(null)
  const [groups, setGroups] = useState<Group[]>([])
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null)
  const [events, setEvents] = useState<Event[]>([])
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null)
  const [emojiMap, setEmojiMap] = useState<Record<number, EmojiType>>({})
  const [roundtableState, setRoundtable] = useState<{ eventId: number; value: Roundtable }>()
  const [timeline, setTimeline] = useState<TimelineState>()
  const [timelineError, setTimelineError] = useState<number>()
  const [planner, setPlanner] = useState<{ eventId: number; value?: PlannerHint }>()
  const [draft, setDraft] = useState<{ eventId: number; text: string; reply?: Message; recipientId?: number } | null>(null)
  const eventId = selectedEvent?.groupId === selectedGroup?.id ? selectedEvent?.id : undefined
  const roundtable = roundtableState?.eventId === eventId ? roundtableState?.value : undefined
  const [jump, setJump] = useState<{ eventId: number; messageId: number }>()
  const { result: membersResult, reload: reloadPeople } = useGroupPeople(selectedGroup?.id, me?.userId)
  const currentDraft = draft?.eventId === eventId ? draft : null
  const text = currentDraft?.text ?? ''
  const replyTarget = currentDraft?.reply
  const privateReply = replyTarget?.recipientId != null
  const recipientId = privateReply && replyTarget ? peerForPrivateMessage(replyTarget, me?.userId) : currentDraft?.recipientId
  const [sending, setSending] = useState(false)
  const pendingSend = useRef(false)
  const [sendError, setSendError] = useState<{ eventId: number; message: string } | null>(null)
  const chatInput = useRef<HTMLInputElement>(null)
  const selectReply = (reply: Message) => {
    if (!eventId || !me || pendingSend.current || !canReply(reply)) return
    if (recipientId != null && peerForPrivateMessage(reply, me.userId) !== recipientId) {
      setSendError({ eventId, message: 'Your draft is private to someone else. Change its audience before replying here.' })
      return
    }
    setDraft({ eventId, text, reply, recipientId: reply.recipientId == null ? recipientId : undefined })
    setSendError(null)
    chatInput.current?.focus()
  }
  const [hoveredMember, setHoveredMember] = useState<number | null>(null)
  const [hoveredEmoji, setHoveredEmoji] = useState<HoveredEmoji | null>(null)
  const [hoveredStat, setHoveredStat] = useState<Status | null>(null)
  const [currentView, setCurrentView] = useState<'suggest' | 'current' | 'all'>('current')
  const [suggestName, setSuggestName] = useState('')
  const [suggestMsg, setSuggestMsg] = useState('')
  const [suggestLoading, setSuggestLoading] = useState(false)
  const [suggestError, setSuggestError] = useState('')
  const [newGroupName, setNewGroupName] = useState('')
  const [newGroupLoading, setNewGroupLoading] = useState(false)
  const [newGroupError, setNewGroupError] = useState('')
  const [smallView, setSmallView] = useState<'roundtable' | 'chat'>('chat')
  const [windowWidth, setWindowWidth] = useState(window.innerWidth)
  const [showInvite, setShowInvite] = useState(false)
  const inviteRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const closeToBottom = useRef(true)
  const opened = useRef<number | undefined>(undefined)
  const lastContainer = useRef<HTMLDivElement | null>(null)
  const pinnedScrollTop = useRef(0)
  const lastMessageId = useRef<number | undefined>(undefined)
  const activeEventRef = useRef(eventId)
  const timelineRevision = useRef(0)
  const refreshTimelineRef = useRef<() => void>(() => {})

  useLayoutEffect(() => { activeEventRef.current = eventId }, [eventId])

  useLayoutEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const isSmall = windowWidth < 900

  useLayoutEffect(() => {
    const page = document.querySelector('.page') as HTMLElement | null
    if (!page) return
    const prev = page.style.padding
    page.style.padding = '0'
    return () => { page.style.padding = prev }
  }, [])

  // Close invite panel on outside click
  useEffect(() => {
    function onOutside(e: MouseEvent) {
      if (inviteRef.current && !inviteRef.current.contains(e.target as Node)) {
        setShowInvite(false)
      }
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [])

  // Load me, emoji types on mount
  useEffect(() => {
    apiGet<Me>('/auth/me').then(setMe).catch(() => {})
    fetch(`${API_BASE}/emoji-types`)
      .then(r => r.json())
      .then((types: EmojiType[]) => { const m: Record<number, EmojiType> = {}; types.forEach(t => m[t.id] = t); setEmojiMap(m) })
      .catch(() => {})
  }, [])

  // Load groups when me is available, restore last selected group
  useEffect(() => {
    if (!me) return
    apiGet<Group[]>('/groups').then(gs => {
      setGroups(gs)
      if (gs.length === 0) return
      const savedGroupId = Number(localStorage.getItem('bubble_groupId'))
      const restored = savedGroupId ? gs.find(g => g.id === savedGroupId) : null
      setSelectedGroup(restored ?? gs[0])
    }).catch(() => {})
  }, [me])

  // Group and event requests are scoped so a slow response cannot switch chats back.
  useEffect(() => {
    if (!selectedGroup) return
    let active = true
    localStorage.setItem('bubble_groupId', String(selectedGroup.id))
    setEvents([])
    setSelectedEvent(null)
    apiGet<Event[]>(`/groups/${selectedGroup.id}/events`).then(evts => {
      if (!active) return
      setEvents(evts)
      const saved = Number(localStorage.getItem('bubble_eventId'))
      setSelectedEvent(evts.find(event => event.id === saved) ?? evts[0] ?? null)
    }).catch(() => {})
    return () => { active = false }
  }, [selectedGroup])

  useEffect(() => {
    if (!eventId || !me) return
    const eid = eventId
    let active = true
    let fetching = false
    let fetchAgain = false
    let socket: WebSocket | undefined
    let reconnect: ReturnType<typeof setTimeout> | undefined
    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    const loadTimeline = async () => {
      if (fetching) { fetchAgain = true; return }
      fetching = true
      const revision = timelineRevision.current
      try {
        const rows = await apiGet<Message[]>(`/events/${eid}/messages?viewerUserId=${me.userId}`)
        if (active && timelineRevision.current === revision) {
          setTimeline({ eventId: eid, messages: chronological(rows.filter(row => row.eventId === eid && visibleTo(row, me.userId))) })
          setTimelineError(undefined)
        }
      } catch { if (active) setTimelineError(eid) }
      finally {
        fetching = false
        if (active && fetchAgain) { fetchAgain = false; void loadTimeline() }
      }
    }
    let roundtableRequest = 0
    const loadRoundtable = () => {
      const request = ++roundtableRequest
      apiGet<Roundtable>(`/roundtable?eventId=${eid}&viewerUserId=${me.userId}`).then(value => {
        if (active && request === roundtableRequest) setRoundtable({ eventId: eid, value })
      }).catch(() => {})
    }
    const loadDetails = () => {
      loadRoundtable()
      apiGet<Event>(`/events/${eid}`).then(updated => {
        if (!active) return
        setSelectedEvent(prev => prev?.id === eid ? updated : prev)
        setEvents(prev => prev.map(event => event.id === updated.id ? updated : event))
      }).catch(() => {})
    }
    let planRequest = 0
    const loadPlanner = () => {
      const request = ++planRequest
      apiGet<PlannerHint>(`/events/${eid}/planner`).then(value => {
        if (active && request === planRequest) setPlanner({ eventId: eid, value })
      }).catch(() => { if (active && request === planRequest) setPlanner({ eventId: eid }) })
    }
    const refreshEvent = () => { void loadTimeline(); loadDetails(); loadPlanner() }
    const queueRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer)
      refreshTimer = setTimeout(refreshEvent, 140)
    }
    function connect() {
      if (!active || !API_BASE) return
      const endpoint = new URL(API_BASE, window.location.href)
      endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:'
      endpoint.searchParams.set('eventId', String(eid))
      socket = new WebSocket(endpoint)
      socket.onopen = queueRefresh
      // A socket notification is only a refresh hint. The authorized REST timeline
      // is the sole source for content, user-specific collapse state, and poll votes.
      socket.onmessage = event => {
        try {
          const { type } = JSON.parse(event.data) as { type?: string }
          if (type === 'new_message') void loadTimeline()
          else queueRefresh()
        } catch { queueRefresh() }
      }
      socket.onclose = () => { if (active) reconnect = setTimeout(connect, 3500) }
    }
    refreshTimelineRef.current = refreshEvent
    // Don't hold up chat if the optional planner endpoint is unavailable.
    const plannerTimer = setTimeout(() => {
      if (active) setPlanner(prev => prev?.eventId === eid ? prev : { eventId: eid })
    }, 1000)
    refreshEvent()
    connect()
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') refreshEvent()
    }, 5000)
    const loadOnFocus = () => { if (document.visibilityState === 'visible') queueRefresh() }
    document.addEventListener('visibilitychange', loadOnFocus)
    return () => {
      active = false
      socket?.close()
      clearTimeout(reconnect)
      clearTimeout(refreshTimer)
      clearTimeout(plannerTimer)
      clearInterval(interval)
      document.removeEventListener('visibilitychange', loadOnFocus)
      refreshTimelineRef.current = () => {}
    }
  }, [eventId, me])

  const displayMessages = timeline && timeline.eventId === eventId ? timeline.messages : []
  const lastId = displayMessages.at(-1)?.id
  const timelineReady = timeline?.eventId === eventId && eventId != null
  useLayoutEffect(() => {
    const container = messagesContainerRef.current
    if (!container || !eventId || !timelineReady || planner?.eventId !== eventId) return
    const markerFor = (id?: number | null) => Number.isSafeInteger(id)
      ? container.querySelector<HTMLElement>(`[data-message-id="${id}"]`) : null
    const jumpMarker = jump?.eventId === eventId ? markerFor(jump.messageId) : null
    if (jumpMarker) {
      opened.current = eventId
      pinnedScrollTop.current = jumpMarker.offsetTop
      container.scrollTop = pinnedScrollTop.current
      jumpMarker.focus({ preventScroll: true })
      closeToBottom.current = false
      lastMessageId.current = lastId
      lastContainer.current = container
      setJump(undefined)
      return
    }
    if (opened.current !== eventId) {
      opened.current = eventId
      lastMessageId.current = lastId
      const marker = markerFor(planner.value?.openAtMessageId)
      container.scrollTop = marker ? marker.offsetTop : container.scrollHeight
      closeToBottom.current = !marker || container.scrollHeight - container.clientHeight - container.scrollTop < 80
    } else if (container !== lastContainer.current) {
      container.scrollTop = closeToBottom.current ? container.scrollHeight : pinnedScrollTop.current
    } else if (lastMessageId.current !== lastId && closeToBottom.current) {
      container.scrollTop = container.scrollHeight
    }
    lastMessageId.current = lastId
    lastContainer.current = container
    pinnedScrollTop.current = container.scrollTop
  }, [eventId, timelineReady, planner, lastId, currentView, smallView, jump])

  const sendMessage = async () => {
    if (!text.trim() || !eventId || !me || pendingSend.current || (privateReply && recipientId == null)) return
    pendingSend.current = true
    setSending(true)
    setSendError(null)
    try {
      const message = await apiPost<Message>(recipientId == null ? '/messages' : '/messages/private', {
        eventId, senderId: me.userId, content: text.trim(),
        ...(replyTarget ? { replyToId: replyTarget.id } : {}),
        ...(recipientId == null ? {} : { recipientId }),
      })
      if (recipientId != null && message.recipientId !== recipientId) {
        throw new Error('The server did not confirm private delivery. Your draft is still here.')
      }
      setDraft(prev => prev === currentDraft ? null : prev)
      if (activeEventRef.current === eventId) {
        timelineRevision.current++
        closeToBottom.current = true
        setTimeline(prev => prev?.eventId === eventId && !prev.messages.some(row => row.id === message.id) && visibleTo(message, me.userId)
          ? { eventId, messages: chronological([...prev.messages, message]) } : prev)
        refreshTimelineRef.current()
      }
    } catch (err) {
      setSendError({ eventId, message: err instanceof Error ? err.message : 'Failed to send message' })
    } finally {
      pendingSend.current = false
      setSending(false)
    }
  }

  const handleCreateGroup = async () => {
    if (!newGroupName.trim() || !me) { setNewGroupError('Enter a group name.'); return }
    setNewGroupLoading(true)
    setNewGroupError('')
    try {
      const group = await apiPost<Group>('/groups', { name: newGroupName.trim() })
      setGroups(prev => [...prev, group])
      setSelectedGroup(group)
      setNewGroupName('')
    } catch (err: unknown) {
      setNewGroupError((err as Error)?.message ?? 'Failed to create group.')
    }
    setNewGroupLoading(false)
  }

  const handleCreateEvent = async () => {
    if (!suggestName.trim() || !suggestMsg.trim() || !me || !selectedGroup) {
      setSuggestError('Please fill in both fields.')
      return
    }
    setSuggestLoading(true)
    setSuggestError('')
    try {
      // Backend creates the initial message and auto-polls in one call
      const event = await apiPost<Event>(`/groups/${selectedGroup.id}/events`, {
        name: suggestName.trim(),
        initialMessage: suggestMsg.trim(),
      })
      setEvents(prev => [event, ...prev])
      setSelectedEvent(event)
      localStorage.setItem('bubble_eventId', String(event.id))
      setCurrentView('current')
      setSuggestName('')
      setSuggestMsg('')
    } catch (err: unknown) {
      setSuggestError((err as Error)?.message ?? 'Failed to create event.')
    }
    setSuggestLoading(false)
  }

  // ── Derived ──
  const allMembers = roundtable?.members ?? []
  const comingEmojiId    = Object.values(emojiMap).find(e => e.name === 'coming')?.id    ?? null
  const notComingEmojiId = Object.values(emojiMap).find(e => e.name === 'not_coming')?.id ?? null
  const maybeEmojiId     = Object.values(emojiMap).find(e => e.name === 'maybe')?.id      ?? null
  // The API already personalizes contextual signals. Don't hide entire people on the client.
  const members = allMembers

  const comingMembers       = allMembers.filter(m => getMemberStatus(m, comingEmojiId, notComingEmojiId, maybeEmojiId) === 'coming')
  const notRespondedMembers = allMembers.filter(m => getMemberStatus(m, comingEmojiId, notComingEmojiId, maybeEmojiId) === 'not-responded')
  const notComingMembers    = allMembers.filter(m => getMemberStatus(m, comingEmojiId, notComingEmojiId, maybeEmojiId) === 'not-coming')

  const replyIndex = new Map(displayMessages.map(message => [message.id, message]))
  const planItems = planner?.eventId === eventId ? planner?.value?.items ?? [] : []
  const activity = decided(planItems, 'activity')
  const attendanceNote = decided(planItems, 'attendance')


  const c = th(darkMode)

  return (
    <div className="event-shell" style={{
      position: 'fixed', top: 52, bottom: 0,
      left: '50%', transform: 'translateX(-50%)',
      width: '100%', maxWidth: 1380,
      overflow: 'hidden',
      background: c.pageBg,
      transition: 'background 0.2s',
      zIndex: 0,
      display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: isSmall ? 8 : 12,
      padding: isSmall ? 8 : 16, boxSizing: 'border-box',
    }}>

      {/* Top header */}
      <div className="event-top" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '0 4px', flexShrink: 0 }}>
        <div style={{ fontSize: 22, fontWeight: 700, color: c.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 240, minWidth: 0 }}>
          {activity ?? selectedEvent?.name ?? (selectedGroup ? '—' : 'No group')}
        </div>

        {/* Invite button with panel */}
        {selectedGroup && !me?.guest && (
          <div className="event-invite-anchor" ref={inviteRef} style={{ position: 'relative' }}>
            <button
              type="button"
              title="Invite members"
              aria-label="Invite members"
              onClick={() => setShowInvite(v => !v)}
              style={{
                height: 36, width: 36, borderRadius: '50%',
                border: `1px solid ${c.border}`, background: showInvite ? c.muted : 'transparent',
                color: c.textSub, cursor: 'pointer', flexShrink: 0, fontSize: 14,
              }}
            >
              👤+
            </button>
            {showInvite && (
              <InvitePanel
                groupId={selectedGroup.id}
                darkMode={darkMode}
                onClose={() => setShowInvite(false)}
                onInvited={reloadPeople}
              />
            )}
          </div>
        )}

        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <span style={{ fontSize: 12, color: c.textSub, fontWeight: 500 }}>Dark Mode</span>
          <Toggle on={darkMode} onToggle={onToggleTheme} />
        </div>
      </div>

      {/* Small-screen tab strip */}
      {isSmall && (
        <div className="event-mobile-switch" style={{
          display: 'flex', flexShrink: 0,
          background: c.muted, borderRadius: 12, padding: 4, gap: 4,
        }}>
          {(['roundtable', 'chat'] as const).map(view => (
            <button
              key={view}
              aria-pressed={smallView === view}
              onClick={() => setSmallView(view)}
              style={{
                flex: 1, padding: '7px 0', borderRadius: 9, border: 'none',
                background: smallView === view ? c.tabActiveBg : c.tabInactBg,
                color: smallView === view ? c.text : c.textSub,
                fontWeight: smallView === view ? 600 : 400,
                fontSize: 13, cursor: 'pointer',
                boxShadow: smallView === view ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                transition: 'all 0.15s',
              }}
            >
              {view === 'roundtable' ? '🧑‍🤝‍🧑 Round Table' : '💬 Chat'}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'stretch', gap: 16, minHeight: 0, flex: 1 }}>

      {/* ── Left — Round Table ── */}
      {(!isSmall || smallView === 'roundtable') && <div className="event-roundtable" style={{
        flex: isSmall ? '1' : '0 0 clamp(380px, 46%, 660px)',
        background: c.panelBg,
        borderRadius: 24, padding: '14px 16px 12px',
        boxShadow: darkMode ? '0 1px 8px rgba(0,0,0,0.3)' : '0 1px 8px rgba(0,0,0,0.07)',
        display: 'flex', flexDirection: 'column',
        boxSizing: 'border-box', overflow: 'hidden', minHeight: 0,
        transition: 'background 0.2s',
      }}>

        {/* Group + Event selectors */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
          {/* Group selector */}
          <div className="event-select-wrap" style={{ position: 'relative' }}>
            <select
              style={{
                appearance: 'none', paddingLeft: 12, paddingRight: 28, paddingTop: 6, paddingBottom: 6,
                fontSize: 13, color: 'white', borderRadius: 20, cursor: 'pointer',
                background: GRAD, border: 'none', outline: 'none',
              }}
              value={selectedGroup?.id ?? ''}
              onChange={e => {
                const g = groups.find(g => g.id === Number(e.target.value))
                if (g) setSelectedGroup(g)
              }}
            >
              <option value="">Select Group</option>
              {groups.map(g => (
                <option key={g.id} value={g.id} style={{ background: '#1e293b' }}>{g.name}</option>
              ))}
            </select>
            <span style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', color: 'white', fontSize: 9, pointerEvents: 'none' }}>▾</span>
          </div>

          {/* Event selector — only shown if group is selected */}
          {selectedGroup && (
            <div className="event-select-wrap" style={{ position: 'relative' }}>
              <select
                style={{
                  appearance: 'none', paddingLeft: 12, paddingRight: 28, paddingTop: 6, paddingBottom: 6,
                  fontSize: 13, color: c.text, borderRadius: 20, cursor: 'pointer',
                  background: c.muted, border: `1px solid ${c.border}`, outline: 'none',
                }}
                value={selectedEvent?.id ?? ''}
                onChange={e => {
                  const ev = events.find(ev => ev.id === Number(e.target.value))
                  if (ev) { setSelectedEvent(ev); localStorage.setItem('bubble_eventId', String(ev.id)) }
                }}
              >
                <option value="">Select Event</option>
                {events.map(ev => (
                  <option key={ev.id} value={ev.id} style={{ background: '#1e293b', color: 'white' }}>{ev.name}</option>
                ))}
              </select>
              <span style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', color: c.textSub, fontSize: 9, pointerEvents: 'none' }}>▾</span>
            </div>
          )}
        </div>

        {/* Donut Ring */}
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 0, overflow: 'hidden', marginTop: -10 }} className="event-ring">
          <DonutRing
            members={members}
            emojiMap={emojiMap}
            hoveredMember={hoveredEmoji ? null : hoveredMember}
            hoveredEmoji={hoveredEmoji}
            onHover={setHoveredMember}
            onEmojiHover={setHoveredEmoji}
            darkMode={darkMode}
          />
        </div>

        {/* Stats */}
        <EventStats
          coming={comingMembers.length}
          notResponded={notRespondedMembers.length}
          notComing={notComingMembers.length}
          comingMembers={comingMembers}
          notRespondedMembers={notRespondedMembers}
          notComingMembers={notComingMembers}
          hoveredStat={hoveredStat}
          onStatHover={setHoveredStat}
          darkMode={darkMode}
          attendanceNote={attendanceNote}
        />

        {/* Event Details */}
        <div style={{ marginTop: 4, padding: '0 4px' }}>
          <EventDetails event={selectedEvent} darkMode={darkMode} items={planItems} />
        </div>
        <div className="chat-surface">
          {roundtable?.promotedMessages?.slice(0, 3).map(message => (
            <button className="chat-spotlight" type="button" key={message.id}
              onClick={() => {
                if (!eventId) return
                setCurrentView('current')
                setSmallView('chat')
                setJump({ eventId, messageId: message.id })
              }}>
              <strong>Round Table · {message.senderName}</strong>
              <span>{message.content}</span>
            </button>
          ))}
        </div>
      </div>}

      {/* ── Right — Messaging ── */}
      {(!isSmall || smallView === 'chat') && <div style={{
        flex: 1, minWidth: isSmall ? 0 : 280, background: c.panelBg,
        borderRadius: 24, boxShadow: darkMode ? '0 1px 8px rgba(0,0,0,0.3)' : '0 1px 8px rgba(0,0,0,0.07)',
        overflow: 'hidden', display: 'flex', flexDirection: 'column',
        boxSizing: 'border-box', transition: 'background 0.2s',
      }}>

        {/* Tabs */}
        <div style={{ display: 'flex', flexShrink: 0, borderBottom: `1px solid ${c.border}` }}>
          <button
            onClick={() => setCurrentView('suggest')}
            style={{
              flex: 1, padding: '10px 16px', fontSize: 14, fontWeight: 500,
              background: GRAD, color: 'white',
              border: 'none', cursor: 'pointer', borderRadius: '24px 0 0 0',
              opacity: currentView === 'suggest' ? 1 : 0.85,
              transition: 'opacity 0.15s',
            }}
          >
            + New
          </button>
          <button
            onClick={() => setCurrentView('current')}
            style={{
              flex: 1, padding: '10px 16px', fontSize: 14, fontWeight: 500,
              background: currentView === 'current' ? c.muted : c.panelBg,
              color: currentView === 'current' ? c.text : c.textFaint,
              border: 'none', cursor: 'pointer',
              transition: 'background 0.15s, color 0.15s',
            }}
          >
            Current Event
          </button>
          <button
            onClick={() => setCurrentView('all')}
            style={{
              flex: 1, padding: '10px 16px', fontSize: 14, fontWeight: 500,
              background: currentView === 'all' ? c.muted : c.panelBg,
              color: currentView === 'all' ? c.text : c.textFaint,
              border: 'none', cursor: 'pointer',
              borderLeft: `1px solid ${c.border}`,
              borderRadius: '0 24px 0 0',
              transition: 'background 0.15s, color 0.15s',
            }}
          >
            All Events
          </button>
        </div>

        {/* ── New Event form ── */}
        {currentView === 'suggest' && (
          <div style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column', padding: isSmall ? '14px 12px' : '28px 32px', gap: 20 }}>

            {/* ── New Group ── */}
            {!me?.guest && <div style={{ borderRadius: 14, border: `1px solid ${c.border}`, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: c.text }}>New Group</h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  value={newGroupName}
                  onChange={e => setNewGroupName(e.target.value)}
                  placeholder="e.g. College Friends"
                  onKeyDown={e => e.key === 'Enter' && handleCreateGroup()}
                  style={{ flex: 1, minWidth: 0, borderRadius: 8, border: `1.5px solid ${c.border}`, padding: '8px 12px', fontSize: 13, color: c.text, outline: 'none', background: c.inputBg }}
                  onFocus={e => (e.target.style.borderColor = '#93c5fd')}
                  onBlur={e => (e.target.style.borderColor = c.border)}
                />
                <button
                  onClick={handleCreateGroup}
                  disabled={newGroupLoading || !me}
                  style={{
                    background: GRAD, color: 'white', border: 'none', borderRadius: 8,
                    padding: '8px 16px', fontSize: 13, fontWeight: 600,
                    cursor: (newGroupLoading || !me) ? 'not-allowed' : 'pointer',
                    opacity: (newGroupLoading || !me) ? 0.7 : 1, whiteSpace: 'nowrap',
                  }}
                >
                  {newGroupLoading ? '…' : 'Create'}
                </button>
              </div>
              {newGroupError && <p style={{ margin: 0, fontSize: 12, color: '#ef4444' }}>{newGroupError}</p>}
              {!me && <p style={{ margin: 0, fontSize: 12, color: c.textFaint }}>Sign in to create a group.</p>}
            </div>}

            <div style={{ height: 1, background: c.border }} />

            <div>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: c.text }}>New Event</h3>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: c.textFaint }}>
                {selectedGroup ? `Adding to "${selectedGroup.name}"` : 'Create or select a group first.'}
              </p>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label htmlFor="event-name" style={{ fontSize: 13, fontWeight: 600, color: c.textSub }}>Event name</label>
              <input
                id="event-name"
                value={suggestName}
                onChange={e => setSuggestName(e.target.value)}
                placeholder="e.g. Park Hangout Saturday"
                disabled={!selectedGroup}
                style={{ borderRadius: 10, border: `1.5px solid ${c.border}`, padding: '9px 14px', fontSize: 14, color: c.text, outline: 'none', background: c.inputBg }}
                onFocus={e => { (e.target as HTMLInputElement).style.borderColor = '#93c5fd' }}
                onBlur={e => { (e.target as HTMLInputElement).style.borderColor = c.border }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label htmlFor="event-opening" style={{ fontSize: 13, fontWeight: 600, color: c.textSub }}>Initial message</label>
              <textarea
                id="event-opening"
                value={suggestMsg}
                onChange={e => setSuggestMsg(e.target.value)}
                placeholder="e.g. Hey everyone! Who's down for a park hangout this Saturday at 3pm?"
                rows={4}
                disabled={!selectedGroup}
                style={{ borderRadius: 10, border: `1.5px solid ${c.border}`, padding: '9px 14px', fontSize: 14, color: c.text, outline: 'none', background: c.inputBg, resize: 'none', fontFamily: 'inherit' }}
                onFocus={e => { (e.target as HTMLTextAreaElement).style.borderColor = '#93c5fd' }}
                onBlur={e => { (e.target as HTMLTextAreaElement).style.borderColor = c.border }}
              />
            </div>
            {suggestError && <p style={{ margin: 0, fontSize: 13, color: '#ef4444' }}>{suggestError}</p>}
            <button
              onClick={handleCreateEvent}
              disabled={suggestLoading || !selectedGroup}
              style={{
                background: GRAD, color: 'white', border: 'none', borderRadius: 12,
                padding: '11px 24px', fontSize: 14, fontWeight: 600,
                cursor: (suggestLoading || !selectedGroup) ? 'not-allowed' : 'pointer',
                opacity: (suggestLoading || !selectedGroup) ? 0.7 : 1, alignSelf: 'flex-start',
                boxShadow: '0 2px 8px rgba(96,165,250,0.25)', transition: 'opacity 0.15s',
              }}
            >
              {suggestLoading ? 'Creating…' : 'Create Event'}
            </button>
          </div>
        )}

        {/* ── Current Event chat ── */}
        {currentView === 'current' && (
          <>
            <div style={{ padding: '16px 20px 12px', flexShrink: 0 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: c.text, lineHeight: 1.3 }}>
                  {activity ?? selectedEvent?.name ?? (selectedGroup ? 'No events yet' : 'No group selected')}
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: c.textFaint }}>
                  {selectedGroup?.name ?? 'Select a group to get started'}
                </p>
              </div>
            </div>

            <div style={{ height: 1, background: c.border, flexShrink: 0 }} />

            <div
              key={eventId}
              className="chat-surface chat-history"
              ref={messagesContainerRef}
              aria-label="Message history"
              onScroll={event => {
                const el = event.currentTarget
                pinnedScrollTop.current = el.scrollTop
                closeToBottom.current = el.scrollHeight - el.clientHeight - el.scrollTop < 80
              }}
              style={{ flex: 1, overflowY: 'auto', padding: '12px 20px', display: 'flex', flexDirection: 'column', minHeight: 0, position: 'relative' }}
            >
              {!eventId
                ? <p style={{ fontSize: 13, color: c.textSub, textAlign: 'center', marginTop: 32 }}>
                    {selectedGroup ? 'No events in this group yet. Create one with + New.' : 'Sign in and select a group to get started.'}
                  </p>
                : timelineError === eventId && !timelineReady
                  ? <p role="alert">Couldn't load messages. <button type="button" onClick={() => refreshTimelineRef.current()}>Try again</button></p>
                  : !timelineReady ? <p role="status">Loading messages…</p>
                  : displayMessages.length === 0
                    ? <p style={{ fontSize: 13, color: c.textSub, textAlign: 'center', marginTop: 32 }}>No messages yet</p>
                    : displayMessages.map((msg, index) => {
                        const { continued, timeBreak } = chatSpacing(msg, displayMessages[index - 1])
                        const next = displayMessages[index + 1]
                        const nextContinues = next ? chatSpacing(next, msg).continued : false
                        return <ChatEntry key={msg.id} message={msg} parent={replyParent(msg, replyIndex)} viewerId={me?.userId}
                          people={membersResult?.people ?? []} timeBreak={timeBreak} showTime={!msg.isAutoPoll && !nextContinues}
                          onReply={me && canReply(msg) && !sending ? () => selectReply(msg) : undefined}>
                          <MessageItem msg={msg} meId={me?.userId ?? null} darkMode={darkMode}
                            continued={continued} showTime={Boolean(msg.isAutoPoll)} onPollChange={() => refreshTimelineRef.current()} />
                        </ChatEntry>
                      })
              }
            </div>
            <div className="chat-surface">
              <ChatComposer key={eventId} inputRef={chatInput} value={text} onChange={value => {
                if (eventId) setDraft({ ...currentDraft, eventId, text: value })
              }} onSend={sendMessage}
                disabled={!eventId || !me} sending={sending} reply={replyTarget}
                onCancelReply={() => setDraft(prev => prev ? { ...prev, reply: undefined, recipientId } : null)}
                people={membersResult?.people} peopleError={membersResult?.error} reloadPeople={reloadPeople}
                recipientId={recipientId} privateReply={privateReply}
                onRecipient={(id, draftText) => { if (eventId) setDraft({ ...currentDraft, eventId, text: draftText ?? text, recipientId: id }) }}
                error={sendError?.eventId === eventId ? sendError?.message : undefined}
                placeholder={eventId && me ? 'Type a message...' : eventId ? 'Sign in to send messages' : 'Select an event first'} />
            </div>
          </>
        )}

        {/* ── All Events list ── */}
        {currentView === 'all' && (
          <div style={{ flex: 1, overflow: 'auto', padding: '20px 24px' }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: c.text }}>
              {selectedGroup ? `Events in ${selectedGroup.name}` : 'All Events'}
            </h3>
            <p style={{ marginTop: 4, marginBottom: 16, fontSize: 12, color: c.textFaint }}>
              {selectedGroup ? 'Click an event to view its chat.' : 'Select a group to see events.'}
            </p>
            {events.length === 0 && selectedGroup && (
              <p style={{ fontSize: 12, color: c.textFaint }}>No events yet. Create one with + New.</p>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {events.map(event => (
                <button
                  key={event.id}
                  onClick={() => { setSelectedEvent(event); localStorage.setItem('bubble_eventId', String(event.id)); setCurrentView('current') }}
                  style={{
                    width: '100%', textAlign: 'left', borderRadius: 12,
                    border: `1.5px solid ${selectedEvent?.id === event.id ? '#93c5fd' : c.border}`,
                    padding: '10px 14px', cursor: 'pointer',
                    background: selectedEvent?.id === event.id ? (darkMode ? '#1e3a5f' : '#eff6ff') : c.panelBg,
                  }}
                >
                  <div style={{ fontSize: 14, fontWeight: 500, color: c.text }}>{event.name}</div>
                  <div style={{ fontSize: 12, color: c.textFaint, marginTop: 2 }}>{event.location || 'No location yet'}</div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>}
      </div>
    </div>
  )
}

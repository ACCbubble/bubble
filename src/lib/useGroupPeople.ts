import { useCallback, useEffect, useState } from 'react'
import { apiGet } from '../api'
import type { Person } from './replies'

type Member = { userId: number; user: { id: number; name: string } }
type Result = { groupId: number; people: Person[]; error?: boolean }

export function useGroupPeople(groupId?: number, viewerId?: number) {
  const [result, setResult] = useState<Result>()
  const [revision, setRevision] = useState(0)
  const reload = useCallback(() => setRevision(r => r + 1), [])
  useEffect(() => {
    if (!groupId || !viewerId) return
    let active = true
    apiGet<Member[]>(`/groups/${groupId}/members`).then(rows => {
      if (active) setResult({
        groupId,
        people: rows.flatMap(row => row.user && row.userId !== viewerId ? [row.user] : [])
          .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id),
      })
    }).catch(() => { if (active) setResult({ groupId, people: [], error: true }) })
    return () => { active = false }
  }, [groupId, viewerId, revision])
  return { result: result?.groupId === groupId ? result : undefined, reload }
}

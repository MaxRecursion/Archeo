import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

const KEYS = ['repo', 'branch', 'tab', 'view', 'node', 'line', 'packages', 'unresolved', 'base', 'head'] as const
type Key = typeof KEYS[number]
type Changes = Partial<Record<Key, string | null>>

export function workspacePath(repo: string, branch: string): string {
  return `/explore?${new URLSearchParams({ repo, branch })}`
}

/** The workspace view lives in the URL, so refreshing or sharing a link restores it. */
export function useWorkspaceUrl() {
  const [params, setParams] = useSearchParams()
  const state = useMemo(() => Object.fromEntries(KEYS.map((key) => [key, params.get(key)])) as Record<Key, string | null>, [params])
  const apply = useCallback((current: URLSearchParams, changes: Changes) => {
    const next = new URLSearchParams(current)
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key)
      else next.set(key, value)
    }
    return next
  }, [])
  /** Selections and tabs add a history entry; display settings replace the current one. */
  const update = useCallback((changes: Changes, options?: { replace?: boolean }) => setParams((current) => apply(current, changes), options), [apply, setParams])
  const linkTo = useCallback((changes: Changes) => ({ search: `?${apply(params, changes)}` }), [apply, params])
  return { state, update, linkTo }
}

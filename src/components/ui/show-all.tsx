import { useState } from 'react'
import { Button } from './button'

/** Shortens a long list and says how much is hidden. Give the owner a `key` to reset it with its subject. */
export function useShowAll<T>(items: T[], limit: number, noun: string) {
  const [all, setAll] = useState(false)
  const toggle = items.length > limit
    ? <Button variant="link" size="sm" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${items.length} ${noun}`}</Button>
    : null
  return { visible: all ? items : items.slice(0, limit), toggle }
}

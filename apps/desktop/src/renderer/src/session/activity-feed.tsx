import { useEffect, useRef } from 'react'
import type { ActivityEntry } from '../../../shared/ipc-contract'

function hhmm(ts: string): string {
  const d = new Date(ts)
  return Number.isNaN(d.getTime())
    ? ''
    : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Mono tool-call feed, auto-scrolled to the newest entry. */
export function ActivityFeed({ entries }: { entries: ActivityEntry[] }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight })
  }, [entries.length])

  if (entries.length === 0) {
    return <p className="text-xs italic text-ink-3">Tool activity streams here.</p>
  }
  return (
    <div ref={ref} className="max-h-full overflow-y-auto font-mono text-[10.5px] leading-[1.85] text-ink-2">
      {entries.map((a, i) => (
        <div key={i} className="truncate whitespace-nowrap">
          <span className="text-ink-3">{hhmm(a.ts)}</span>{' '}
          <span className="font-bold text-clay">{a.tool}</span> {a.detail}
        </div>
      ))}
    </div>
  )
}

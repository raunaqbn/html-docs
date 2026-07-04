import type { DiffStat } from '../../../shared/ipc-contract'

/** One-line working-tree summary; hidden entirely outside git repos. */
export function DiffMeter({ stat }: { stat: DiffStat | null }) {
  if (!stat?.isRepo) return null
  return (
    <div className="border-t border-hairline-soft px-4 py-2.5">
      <div className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-ink-3">
        Working diff
      </div>
      <p className="font-mono text-xs text-ink-2">
        {stat.files === 0 ? (
          'working tree clean'
        ) : (
          <>
            {stat.files} {stat.files === 1 ? 'file' : 'files'} ·{' '}
            <span className="font-bold text-moss">+{stat.insertions}</span>{' '}
            <span className="font-bold text-clay">−{stat.deletions}</span>
          </>
        )}
      </p>
    </div>
  )
}

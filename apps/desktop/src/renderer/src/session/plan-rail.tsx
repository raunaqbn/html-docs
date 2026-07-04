import type { PlanStep } from '../../../shared/ipc-contract'

/**
 * Animated step flow: green ✓ for done, glowing clay ring for the current
 * step, hairline circles for upcoming — the canvas plan rail, native.
 */
export function PlanRail({ steps }: { steps: PlanStep[] }) {
  if (steps.length === 0) {
    return <p className="text-xs italic text-ink-3">No plan yet — appears when the agent writes todos.</p>
  }
  return (
    <div className="flex flex-col">
      {steps.map((step, i) => (
        <div key={i} className="flex gap-2.5">
          <div className="flex w-4 flex-col items-center">
            {step.status === 'done' ? (
              <div className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-moss">
                <svg width="9" height="9" viewBox="0 0 10 10" fill="none">
                  <polyline
                    points="8.5,2 4.5,8 1.5,5.5"
                    stroke="#fff"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            ) : step.status === 'doing' ? (
              <div className="mc-step-doing h-4 w-4 shrink-0 rounded-full border-2 border-clay" />
            ) : (
              <div className="h-4 w-4 shrink-0 rounded-full border-2 border-hairline" />
            )}
            {i < steps.length - 1 && <div className="my-0.5 min-h-2.5 w-px flex-1 bg-hairline" />}
          </div>
          <p
            className={`pb-3 text-xs leading-snug ${
              step.status === 'done'
                ? 'text-ink-3 line-through'
                : step.status === 'doing'
                  ? 'font-semibold text-ink'
                  : 'text-ink-3'
            }`}
          >
            {step.text}
          </p>
        </div>
      ))}
    </div>
  )
}

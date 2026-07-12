/**
 * Reusable stat card for the admin dashboard. Extracted from the original
 * monolith admin page so every tab can import it.
 */
export function StatCard({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: React.ElementType
  label: string
  value: number
  sub?: string
}) {
  return (
    <div
      className="rounded-xl border bg-card p-5"
      style={{ borderColor: 'var(--border)' }}
    >
      <div className="flex items-center gap-2 mb-3">
        <Icon className="size-4 text-accent" />
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
      </div>
      <p className="font-serif text-3xl font-semibold tracking-tight text-foreground">
        {value.toLocaleString()}
      </p>
      {sub && <p className="text-xs text-muted-foreground mt-2">{sub}</p>}
    </div>
  )
}

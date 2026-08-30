export default function AppLoading() {
  return (
    <main
      className="min-h-screen bg-background px-6 py-8 sm:px-8"
      aria-label="Loading page"
      aria-busy="true"
    >
      <div className="mx-auto max-w-6xl animate-pulse space-y-8">
        <div className="h-10 w-48 rounded-md bg-muted" />
        <div className="space-y-3">
          <div className="h-8 w-2/3 rounded-md bg-muted" />
          <div className="h-4 w-full max-w-2xl rounded bg-muted/70" />
          <div className="h-4 w-4/5 max-w-xl rounded bg-muted/70" />
        </div>
        <div className="h-64 rounded-xl border border-border bg-card" />
      </div>
    </main>
  )
}

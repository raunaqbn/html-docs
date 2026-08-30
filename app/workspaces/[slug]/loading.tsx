export default function WorkspaceLoading() {
  return (
    <main
      className="flex min-h-screen flex-col bg-background"
      aria-label="Loading workspace"
      aria-busy="true"
    >
      <div className="h-16 border-b border-border bg-background" />
      <div className="flex min-h-0 flex-1">
        <div className="hidden w-[220px] border-r border-border bg-card md:block" />
        <div className="flex-1 animate-pulse px-6 py-10 sm:px-8">
          <div className="mx-auto max-w-6xl space-y-8">
            <div className="h-8 w-64 rounded bg-muted" />
            <div className="h-24 rounded-xl bg-muted/70" />
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="h-64 rounded-xl bg-muted/70" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}

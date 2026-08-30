export default function DocumentLoading() {
  return (
    <main
      className="flex min-h-screen flex-col bg-background"
      aria-label="Loading document"
      aria-busy="true"
    >
      <div className="flex h-14 items-center gap-3 border-b border-border px-4">
        <div className="size-9 animate-pulse rounded-full bg-muted" />
        <div className="h-5 w-52 animate-pulse rounded bg-muted" />
        <div className="ml-auto h-9 w-28 animate-pulse rounded-md bg-muted" />
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="hidden w-72 border-r border-border bg-sidebar sm:block" />
        <div className="flex-1 overflow-hidden bg-muted/30 p-4 sm:p-8">
          <div className="mx-auto h-[calc(100vh-7.5rem)] max-w-4xl animate-pulse rounded-sm bg-card shadow-sm" />
        </div>
      </div>
    </main>
  )
}

import { DocumentList } from '@/components/document-list'

export default function HomePage() {
  return (
    <main className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto flex max-w-6xl items-center justify-between px-8 py-5">
          <div>
            <h1 className="font-serif text-2xl font-semibold tracking-tight">HTML Editor</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Collaborative document editing
            </p>
          </div>
        </div>
      </header>

      {/* Main content */}
      <div className="mx-auto max-w-6xl px-8 py-10">
        <DocumentList />
      </div>
    </main>
  )
}

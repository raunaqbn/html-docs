import { DocumentList } from '@/components/document-list'

export default function HomePage() {
  return (
    <main className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight">HTML Editor</h1>
            <p className="text-sm text-muted-foreground">
              Collaborative HTML document editing
            </p>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-6 py-8">
        <DocumentList />
      </div>
    </main>
  )
}

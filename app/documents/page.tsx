import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getDocuments } from '@/lib/actions/documents'
import { DocumentsList } from '@/components/documents-list'
import { LogOut } from 'lucide-react'

export const metadata = {
  title: 'My Documents',
  description: 'Manage your HTML documents',
}

export default async function DocumentsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  // Redirect to home if not signed in
  if (!user) {
    redirect('/')
  }

  const documents = await getDocuments()

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-background sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl sm:text-3xl font-serif font-bold text-foreground">My Documents</h1>
            <p className="text-sm text-muted-foreground mt-1">{documents.length} document{documents.length !== 1 ? 's' : ''}</p>
          </div>

          {/* Sign out button */}
          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-medium text-foreground">{user.email}</p>
            </div>
            <form action="/auth/sign-out" method="POST">
              <button
                type="submit"
                className="flex items-center gap-2 px-4 py-2 rounded-lg hover:bg-muted transition-colors text-sm text-muted-foreground hover:text-foreground"
              >
                <LogOut className="size-4" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <DocumentsList initialDocuments={documents} />
      </main>
    </div>
  )
}

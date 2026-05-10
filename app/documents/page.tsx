import { redirect } from 'next/navigation'
import Link from 'next/link'
import { FileText } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getDocuments } from '@/lib/actions/documents'
import { DocumentsList } from '@/components/documents-list'
import { UserMenu } from '@/components/user-menu'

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
    <main className="min-h-screen bg-background">
      {/* Header — same chrome as the landing page so the user feels like
          they're still in the same product. UserMenu handles the email +
          sign-out in its dropdown. */}
      <header className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-4 flex items-center justify-between">
          <Link href="/documents" className="flex items-center gap-2">
            <FileText className="size-5 text-accent" />
            <span className="font-semibold">HTML Docs</span>
          </Link>
          <UserMenu />
        </div>
      </header>

      {/* Page heading */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-10 flex items-end justify-between gap-4 flex-wrap">
          <div>
            <p className="eyebrow mb-2">Your library</p>
            <h1 className="font-serif text-3xl md:text-4xl font-semibold tracking-tight leading-[1.1]">
              My Documents
            </h1>
            <p className="text-sm text-muted-foreground mt-2">
              {documents.length} document{documents.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
      </section>

      {/* Documents list */}
      <section className="mx-auto max-w-6xl px-8 py-8">
        <DocumentsList initialDocuments={documents} />
      </section>
    </main>
  )
}

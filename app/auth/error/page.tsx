import Link from 'next/link'
import { FileText, AlertCircle } from 'lucide-react'

export default function AuthErrorPage() {
  return (
    <main className="min-h-screen bg-background flex flex-col">
      <header className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <FileText className="size-5 text-accent" />
            <span className="font-semibold">HTML Docs</span>
          </Link>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-4">
        <div className="text-center max-w-sm">
          <div className="size-14 rounded-full bg-destructive/10 flex items-center justify-center mx-auto mb-5">
            <AlertCircle className="size-7 text-destructive" />
          </div>
          <h1 className="text-xl font-semibold mb-2">Authentication Error</h1>
          <p className="text-muted-foreground mb-8">
            Something went wrong during authentication. The link may have expired or been used already.
          </p>
          <div className="flex flex-col gap-3">
            <Link
              href="/auth/login"
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-accent text-accent-foreground hover:bg-accent-deep transition-colors text-sm font-medium"
            >
              Try signing in again
            </Link>
            <Link
              href="/"
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Back to home
            </Link>
          </div>
        </div>
      </div>
    </main>
  )
}

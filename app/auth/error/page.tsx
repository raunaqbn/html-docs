import Link from 'next/link'
import { AlertCircle } from 'lucide-react'
import { HtmlDocsLogo } from '@/components/html-docs-logo'

export default function AuthErrorPage() {
  return (
    <main className="min-h-screen bg-background flex flex-col">
      <header className="border-b border-foreground/10">
        <div className="mx-auto flex h-16 max-w-5xl items-center px-5 sm:px-8">
          <HtmlDocsLogo href="/" size="sm" />
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-4">
        <div className="text-center max-w-sm">
          <div className="size-14 rounded-full bg-destructive/10 flex items-center justify-center mx-auto mb-5">
            <AlertCircle className="size-7 text-destructive" />
          </div>
          <h1 className="mb-2 font-sans text-xl font-semibold">Authentication error</h1>
          <p className="text-muted-foreground mb-8">
            Something went wrong during authentication. The link may have expired or been used already.
          </p>
          <div className="flex flex-col gap-3">
            <Link
              href="/auth/login"
              className="inline-flex items-center justify-center rounded-md bg-foreground px-5 py-2.5 text-sm font-medium text-background transition-colors hover:bg-foreground/85"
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

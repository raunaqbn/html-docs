import Link from 'next/link'
import { Mail, ArrowLeft } from 'lucide-react'
import { HtmlDocsLogo } from '@/components/html-docs-logo'

export default function SignUpSuccessPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-foreground/10">
        <div className="mx-auto flex h-16 max-w-5xl items-center px-5 sm:px-8">
          <HtmlDocsLogo href="/" size="sm" />
        </div>
      </header>

      <main className="mx-auto max-w-md px-8 py-16">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center size-16 rounded-full mb-6" style={{ background: 'var(--callout-green-bg)' }}>
            <Mail className="size-8" style={{ color: 'var(--callout-green)' }} />
          </div>
          <h1 className="mb-2 font-sans text-3xl font-semibold tracking-[-0.03em]">
            Check your email
          </h1>
          <p className="text-muted-foreground">
            We&apos;ve sent you a confirmation link. Please check your email to verify your account.
          </p>
        </div>

        <div className="rounded-md border border-foreground/10 p-6 text-center">
          <p className="text-sm text-muted-foreground mb-4">
            Didn&apos;t receive the email? Check your spam folder or try signing up again.
          </p>
          <Link
            href="/auth/login"
            className="inline-flex items-center gap-2 text-accent hover:underline font-medium text-sm"
          >
            <ArrowLeft className="size-4" />
            Back to sign in
          </Link>
        </div>
      </main>
    </div>
  )
}

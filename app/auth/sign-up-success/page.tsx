import Link from 'next/link'
import { FileText, Mail, ArrowLeft } from 'lucide-react'

export default function SignUpSuccessPage() {
  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <FileText className="size-5 text-accent" />
            <span className="font-semibold">HTML Editor</span>
          </Link>
        </div>
      </header>

      {/* Content */}
      <main className="mx-auto max-w-md px-8 py-16">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center size-16 rounded-full mb-6" style={{ background: 'var(--callout-green-bg)' }}>
            <Mail className="size-8" style={{ color: 'var(--callout-green)' }} />
          </div>
          <p className="eyebrow mb-3">ALMOST THERE</p>
          <h1 className="font-serif text-3xl font-semibold tracking-tight mb-2">
            Check your email
          </h1>
          <p className="text-muted-foreground">
            We&apos;ve sent you a confirmation link. Please check your email to verify your account.
          </p>
        </div>

        <div className="card-editorial text-center">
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

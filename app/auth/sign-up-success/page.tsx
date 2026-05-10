import Link from 'next/link'
import { FileText, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function SignUpSuccessPage() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6 text-center">
        <Link href="/" className="inline-flex items-center gap-2 text-foreground">
          <FileText className="h-8 w-8" />
          <span className="text-xl font-semibold">HTML Editor</span>
        </Link>

        <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
          <Mail className="h-12 w-12 text-green-600 mx-auto mb-4" />
          <h1 className="text-xl font-semibold text-green-900">Check your email</h1>
          <p className="text-sm text-green-700 mt-2">
            We&apos;ve sent you a confirmation link. Please check your email to verify your account.
          </p>
        </div>

        <Button asChild variant="outline" className="w-full">
          <Link href="/auth/login">Back to sign in</Link>
        </Button>
      </div>
    </div>
  )
}

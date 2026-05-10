import Link from 'next/link'
import { FileText, AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function AuthErrorPage() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6 text-center">
        <Link href="/" className="inline-flex items-center gap-2 text-foreground">
          <FileText className="h-8 w-8" />
          <span className="text-xl font-semibold">HTML Editor</span>
        </Link>

        <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
          <AlertCircle className="h-12 w-12 text-red-600 mx-auto mb-4" />
          <h1 className="text-xl font-semibold text-red-900">Authentication Error</h1>
          <p className="text-sm text-red-700 mt-2">
            Something went wrong during authentication. The link may have expired or been used already.
          </p>
        </div>

        <div className="space-y-2">
          <Button asChild className="w-full">
            <Link href="/auth/login">Try signing in again</Link>
          </Button>
          <Button asChild variant="outline" className="w-full">
            <Link href="/">Go to homepage</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}

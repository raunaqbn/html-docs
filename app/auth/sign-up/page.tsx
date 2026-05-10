import { Suspense } from 'react'
import { SignUpForm } from './sign-up-form'

export const dynamic = 'force-dynamic'

export default function SignUpPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-pulse">Loading...</div>
      </div>
    }>
      <SignUpForm />
    </Suspense>
  )
}

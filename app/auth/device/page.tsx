import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getDeviceLoginRequest } from '@/lib/actions/device-login'
import { HtmlDocsLogo } from '@/components/html-docs-logo'
import { DeviceApprovalCard } from './device-approval-card'

export const dynamic = 'force-dynamic'

/**
 * Browser approval page for a desktop device login.
 *
 * The desktop app opens this URL (`/auth/device?code=…`) after calling
 * `POST /api/v1/auth/device/start`. A signed-in user reviews the device
 * name and clicks Approve; the desktop's poll then claims the handshake
 * and receives a session token acting as that user. Signed-out visitors
 * are bounced through login and land back here.
 */
export default async function DeviceLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>
}) {
  const { code } = await searchParams

  if (!code) {
    return (
      <DeviceShell>
        <p className="text-sm text-muted-foreground">
          This page approves a desktop sign-in, but no login code was provided.
          Start the sign-in from the desktop app.
        </p>
      </DeviceShell>
    )
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    redirect(`/auth/login?redirect=${encodeURIComponent(`/auth/device?code=${code}`)}`)
  }

  const request = await getDeviceLoginRequest(code)
  if (!request) {
    return (
      <DeviceShell>
        <p className="text-sm text-muted-foreground">
          This login request doesn&apos;t exist. Start the sign-in again from the
          desktop app.
        </p>
      </DeviceShell>
    )
  }

  const email = user.email ?? ''
  const meta = user.user_metadata as Record<string, unknown> | undefined
  const displayName =
    (meta?.display_name as string | undefined) ||
    (meta?.full_name as string | undefined) ||
    email.split('@')[0] ||
    'you'

  return (
    <DeviceShell>
      <DeviceApprovalCard
        code={code}
        deviceName={request.deviceName}
        initialStatus={request.status}
        accountLabel={email ? `${displayName} (${email})` : displayName}
      />
    </DeviceShell>
  )
}

function DeviceShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-lg border bg-card p-8 shadow-sm">
        <HtmlDocsLogo href="/documents" size="sm" />
        <h1 className="mb-1 mt-8 text-lg font-semibold">Sign in a device</h1>
        <p className="mb-6 text-xs text-muted-foreground">html-docs.com device login</p>
        {children}
      </div>
    </div>
  )
}

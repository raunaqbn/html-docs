'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Browser side of the desktop device-login handshake.
 *
 * The desktop starts a request via `POST /api/v1/auth/device/start` and
 * sends the user here (`/auth/device?code=…`). These actions are gated on
 * the signed-in Supabase session: approving binds the request to the
 * approving user, and the desktop's next poll claims it and receives an
 * `hds_…` session token acting AS that user.
 */

export interface DeviceLoginRequestView {
  deviceName: string
  status: 'pending' | 'approved' | 'denied' | 'claimed' | 'expired'
}

/** Look up a handshake by its (non-secret) approval code. */
export async function getDeviceLoginRequest(
  approvalCode: string,
): Promise<DeviceLoginRequestView | null> {
  const code = approvalCode.trim()
  if (!code) return null

  const admin = createAdminClient()
  const { data } = await admin
    .from('device_login_requests')
    .select('device_name, status, expires_at')
    .eq('approval_code', code)
    .maybeSingle()
  if (!data) return null

  const expired =
    data.status === 'pending' &&
    new Date(data.expires_at).getTime() < Date.now()
  return {
    deviceName: data.device_name || 'Desktop',
    status: expired
      ? 'expired'
      : (data.status as DeviceLoginRequestView['status']),
  }
}

export type DeviceDecisionResult = { ok: true } | { ok: false; error: string }

async function decideDeviceLogin(
  approvalCode: string,
  decision: 'approved' | 'denied',
): Promise<DeviceDecisionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to approve a device.' }

  const code = approvalCode.trim()
  if (!code) return { ok: false, error: 'Missing approval code.' }

  const admin = createAdminClient()
  // Only a live, still-pending handshake can be decided — single use.
  const { data: updated, error } = await admin
    .from('device_login_requests')
    .update({
      status: decision,
      user_id: decision === 'approved' ? user.id : null,
      approved_at: decision === 'approved' ? new Date().toISOString() : null,
    })
    .eq('approval_code', code)
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString())
    .select('id')
    .maybeSingle()

  if (error) {
    console.error('[device-login] decision error:', error)
    return { ok: false, error: 'Failed to update the login request.' }
  }
  if (!updated) {
    return {
      ok: false,
      error: 'This login request has expired or was already handled. Start again from the desktop app.',
    }
  }
  return { ok: true }
}

/** Approve the handshake — the desktop becomes a device signed in as you. */
export async function approveDeviceLogin(
  approvalCode: string,
): Promise<DeviceDecisionResult> {
  return decideDeviceLogin(approvalCode, 'approved')
}

/** Deny the handshake. */
export async function denyDeviceLogin(
  approvalCode: string,
): Promise<DeviceDecisionResult> {
  return decideDeviceLogin(approvalCode, 'denied')
}

/**
 * Webhook subscriptions + delivery for the v1 collaboration API.
 *
 * A plain module — NOT 'use server'. Registration helpers run with the
 * admin client after the route has authorized the caller; the fan-out /
 * delivery helpers are driven by the cron route
 * (app/api/cron/webhook-deliveries).
 *
 * Delivery model: `document_events` is trigger-populated; `fanOutEvents`
 * turns new events into `webhook_deliveries` rows; `runDeliveries` POSTs
 * them, retrying failures with exponential backoff.
 */

import { createHmac, randomBytes } from 'crypto'
import type { createAdminClient } from '@/lib/supabase/admin'
import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
} from '@/lib/integrations/crypto'
import { assertPublicHttpUrl } from '@/lib/security/public-http-url'

type AdminClient = ReturnType<typeof createAdminClient>

/** Delivery backoff, in seconds, indexed by attempt number (1-based). */
const BACKOFF_SECONDS = [60, 300, 1800, 7200, 21600] // 1m, 5m, 30m, 2h, 6h
const MAX_ATTEMPTS = 6
const DELIVERY_TIMEOUT_MS = 10_000
const FANOUT_EVENTS_PER_WEBHOOK = 500
const DELIVERY_BATCH = 100
const EVENT_RETENTION_DAYS = 90
const DELIVERY_RETENTION_DAYS = 30

export interface WebhookRow {
  id: string
  user_id: string | null
  document_id: string | null
  url: string
  signing_secret: string
  event_types: string[] | null
  description: string | null
  active: boolean
  revoked_at: string | null
  last_event_cursor: string
  last_delivery_at: string | null
  last_status: string | null
  created_at: string
}

/** A webhook as returned to API callers — never includes the secret. */
export type PublicWebhook = Omit<WebhookRow, 'signing_secret'>

const PUBLIC_COLUMNS =
  'id, user_id, document_id, url, event_types, description, active, ' +
  'revoked_at, last_delivery_at, last_status, created_at'

// ---------------------------------------------------------------------
// Crypto helpers
// ---------------------------------------------------------------------

/** Mint a webhook signing secret (`whsec_` + 32 hex chars). */
export function generateSigningSecret(): string {
  return 'whsec_' + randomBytes(16).toString('hex')
}

/** HMAC-SHA256 hex of `body` under `secret` — the X-HtmlDocs-Signature value. */
export function signPayload(secret: string, body: string): string {
  return 'sha256=' + createHmac('sha256', secret).update(body).digest('hex')
}

function decryptWebhookSigningSecret(storedValue: string): string {
  // Plaintext support is intentionally temporary for rolling deploys. The
  // production security migration revokes legacy rows because their values
  // were previously readable through the anonymous API role.
  return storedValue.startsWith('v1.')
    ? decryptIntegrationSecret(storedValue)
    : storedValue
}

/**
 * Reject webhook URLs that could be used for SSRF. The server will POST
 * to whatever is registered, so anything resolving inward is dangerous.
 * https-only, and no loopback / private / link-local / metadata hosts.
 *
 * DNS answers are also checked at registration and immediately before every
 * delivery. Redirects are disabled so a public callback cannot bounce the
 * request into a private network.
 */
export function assertSafeWebhookUrl(raw: string): void {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    throw new Error('Invalid webhook URL.')
  }
  if (u.protocol !== 'https:') {
    throw new Error('Webhook URL must use https.')
  }
  const host = u.hostname.toLowerCase()
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('Webhook URL host is not allowed.')
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const [a, b] = host.split('.').map(Number)
    const privateV4 =
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31)
    if (privateV4) throw new Error('Webhook URL points to a private address.')
  }
  if (
    host === '::1' ||
    host === '::' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80')
  ) {
    throw new Error('Webhook URL points to a private address.')
  }
}

// ---------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------

export interface CreateWebhookInput {
  /** Owner — null only for an anonymous doc registered with a share token. */
  userId: string | null
  /** Null = account-wide (every doc the owner owns). */
  documentId: string | null
  url: string
  eventTypes?: string[] | null
  description?: string | null
}

/**
 * Create a webhook. Validates the URL (SSRF guard) and mints a signing
 * secret. The returned row includes `signing_secret` — show it to the
 * registrant once; `listWebhooksAdmin` never returns it.
 */
export async function createWebhookAdmin(
  admin: AdminClient,
  input: CreateWebhookInput,
): Promise<WebhookRow> {
  assertSafeWebhookUrl(input.url)
  await assertPublicHttpUrl(input.url)
  const signingSecret = generateSigningSecret()

  const { data, error } = await admin
    .from('webhooks')
    .insert({
      user_id: input.userId,
      document_id: input.documentId,
      url: input.url,
      signing_secret: encryptIntegrationSecret(signingSecret),
      event_types:
        input.eventTypes && input.eventTypes.length > 0 ? input.eventTypes : null,
      description: input.description || null,
    })
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(error?.message || 'Failed to create webhook.')
  }
  // The plaintext is returned exactly once and is never persisted.
  return { ...(data as WebhookRow), signing_secret: signingSecret }
}

/** List webhooks for an owner and/or a document. Secret-free. */
export async function listWebhooksAdmin(
  admin: AdminClient,
  filter: { userId?: string; documentId?: string },
): Promise<PublicWebhook[]> {
  let query = admin
    .from('webhooks')
    .select(PUBLIC_COLUMNS)
    .order('created_at', { ascending: false })

  if (filter.userId) query = query.eq('user_id', filter.userId)
  if (filter.documentId) query = query.eq('document_id', filter.documentId)

  const { data, error } = await query
  if (error || !data) {
    console.error('[webhooks-ops] list error:', error)
    return []
  }
  return data as unknown as PublicWebhook[]
}

/**
 * Revoke a webhook (soft delete — stops delivery, keeps the row). Scoped
 * so a caller can only revoke webhooks in its own scope.
 */
export async function revokeWebhookAdmin(
  admin: AdminClient,
  webhookId: string,
  scope: { userId?: string; documentId?: string },
): Promise<boolean> {
  let query = admin
    .from('webhooks')
    .update({ active: false, revoked_at: new Date().toISOString() })
    .eq('id', webhookId)

  if (scope.userId) query = query.eq('user_id', scope.userId)
  if (scope.documentId) query = query.eq('document_id', scope.documentId)

  const { error } = await query
  return !error
}

// ---------------------------------------------------------------------
// Fan-out: new events → pending webhook_deliveries
// ---------------------------------------------------------------------

export async function fanOutEvents(
  admin: AdminClient,
): Promise<{ webhooksScanned: number; deliveriesQueued: number }> {
  const { data: webhooks } = await admin
    .from('webhooks')
    .select('*')
    .eq('active', true)
    .is('revoked_at', null)

  let deliveriesQueued = 0
  const list = (webhooks as WebhookRow[]) || []

  for (const wh of list) {
    // An account-wide webhook needs an owner to scope by; skip if neither.
    if (!wh.document_id && !wh.user_id) continue

    let query = admin
      .from('document_events')
      .select(
        wh.document_id ? 'id, created_at' : 'id, created_at, documents!inner(owner_id)',
      )
      .gt('created_at', wh.last_event_cursor)
      .order('created_at', { ascending: true })
      .limit(FANOUT_EVENTS_PER_WEBHOOK)

    if (wh.document_id) {
      query = query.eq('document_id', wh.document_id)
    } else {
      query = query.eq('documents.owner_id', wh.user_id as string)
    }
    if (wh.event_types && wh.event_types.length > 0) {
      query = query.in('type', wh.event_types)
    }

    const { data: events, error } = await query
    if (error) {
      console.error('[webhooks-ops] fan-out query error:', error)
      continue
    }
    const evs =
      (events as unknown as Array<{ id: string; created_at: string }>) || []
    if (evs.length === 0) continue

    const { error: insertError } = await admin
      .from('webhook_deliveries')
      .upsert(
        evs.map((e) => ({ webhook_id: wh.id, event_id: e.id })),
        { onConflict: 'webhook_id,event_id', ignoreDuplicates: true },
      )
    if (insertError) {
      console.error('[webhooks-ops] fan-out insert error:', insertError)
      continue
    }
    deliveriesQueued += evs.length

    // Advance the watermark past the events we just queued.
    await admin
      .from('webhooks')
      .update({ last_event_cursor: evs[evs.length - 1].created_at })
      .eq('id', wh.id)
  }

  return { webhooksScanned: list.length, deliveriesQueued }
}

// ---------------------------------------------------------------------
// Delivery: POST pending deliveries, retry with backoff
// ---------------------------------------------------------------------

interface EventRow {
  id: string
  document_id: string
  type: string
  actor_type: string | null
  actor_name: string | null
  target_id: string | null
  summary: string | null
  payload: Record<string, unknown> | null
  created_at: string
}

/** POST one delivery's payload to its webhook. */
async function deliverOne(
  webhook: WebhookRow,
  event: EventRow,
  deliveryId: string,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const body = JSON.stringify({
    id: deliveryId,
    event: event.type,
    document_id: event.document_id,
    occurred_at: event.created_at,
    actor: { type: event.actor_type, name: event.actor_name },
    target_id: event.target_id,
    summary: event.summary,
    data: event.payload,
    webhook_id: webhook.id,
  })

  try {
    await assertPublicHttpUrl(webhook.url)
    const res = await fetch(webhook.url, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'HTMLDocs-Webhooks/1',
        'X-HtmlDocs-Event': event.type,
        'X-HtmlDocs-Delivery': deliveryId,
        'X-HtmlDocs-Signature': signPayload(
          decryptWebhookSigningSecret(webhook.signing_secret),
          body,
        ),
      },
      body,
      signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
    })
    if (res.ok) return { ok: true, status: res.status }
    return { ok: false, status: res.status, error: `HTTP ${res.status}` }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'fetch failed' }
  }
}

export async function runDeliveries(
  admin: AdminClient,
): Promise<{ delivered: number; failed: number; retrying: number }> {
  const { data: rows } = await admin
    .from('webhook_deliveries')
    .select('*, webhooks(*), document_events(*)')
    .eq('status', 'pending')
    .lte('next_attempt_at', new Date().toISOString())
    .order('next_attempt_at', { ascending: true })
    .limit(DELIVERY_BATCH)

  let delivered = 0
  let failed = 0
  let retrying = 0

  for (const row of (rows as Array<
    Record<string, unknown> & {
      id: string
      attempts: number
      webhooks: WebhookRow | null
      document_events: EventRow | null
    }
  >) || []) {
    const webhook = row.webhooks
    const event = row.document_events
    const now = new Date().toISOString()

    // Webhook or event vanished / was revoked — abandon the delivery.
    if (!webhook || !event || !webhook.active || webhook.revoked_at) {
      await admin
        .from('webhook_deliveries')
        .update({ status: 'failed', error: 'webhook inactive', last_attempt_at: now })
        .eq('id', row.id)
      failed++
      continue
    }

    const result = await deliverOne(webhook, event, row.id)
    const attempts = row.attempts + 1

    if (result.ok) {
      await admin
        .from('webhook_deliveries')
        .update({
          status: 'delivered',
          attempts,
          last_attempt_at: now,
          response_status: result.status ?? null,
          error: null,
        })
        .eq('id', row.id)
      delivered++
    } else if (attempts >= MAX_ATTEMPTS) {
      await admin
        .from('webhook_deliveries')
        .update({
          status: 'failed',
          attempts,
          last_attempt_at: now,
          response_status: result.status ?? null,
          error: result.error ?? null,
        })
        .eq('id', row.id)
      failed++
    } else {
      const delaySec = BACKOFF_SECONDS[attempts - 1] ?? BACKOFF_SECONDS[BACKOFF_SECONDS.length - 1]
      await admin
        .from('webhook_deliveries')
        .update({
          attempts,
          last_attempt_at: now,
          next_attempt_at: new Date(Date.now() + delaySec * 1000).toISOString(),
          response_status: result.status ?? null,
          error: result.error ?? null,
        })
        .eq('id', row.id)
      retrying++
    }

    await admin
      .from('webhooks')
      .update({
        last_delivery_at: now,
        last_status: result.ok ? 'delivered' : result.error ?? 'failed',
      })
      .eq('id', webhook.id)
  }

  return { delivered, failed, retrying }
}

// ---------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------

/** Delete old events and settled deliveries so the tables stay bounded. */
export async function pruneOldRows(admin: AdminClient): Promise<void> {
  const eventsCutoff = new Date(
    Date.now() - EVENT_RETENTION_DAYS * 86_400_000,
  ).toISOString()
  const deliveriesCutoff = new Date(
    Date.now() - DELIVERY_RETENTION_DAYS * 86_400_000,
  ).toISOString()

  await admin.from('webhook_deliveries')
    .delete()
    .in('status', ['delivered', 'failed'])
    .lt('created_at', deliveriesCutoff)
  await admin.from('document_events').delete().lt('created_at', eventsCutoff)
}

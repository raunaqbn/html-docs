import { createHash } from 'crypto'
import { isAdmin, ssoProviderId } from '@/lib/auth/admin'
import { resolveDocumentRealtimeAccess } from '@/lib/access/document-access'
import { checkAndDebitCredits } from '@/lib/billing-ops'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const maxDuration = 30

// GATEWAY EXEMPTION: chat completions route through OpenRouter
// (`lib/ai/openrouter.ts`), but OpenRouter does not proxy the OpenAI Realtime
// API, so voice mode calls OpenAI directly and needs OPENAI_API_KEY.
const REALTIME_MODEL = 'gpt-realtime-2.1'

type SessionRequest = {
  documentId?: string
  scope?: 'document' | 'library'
}

/**
 * Mints a short-lived Realtime client secret. The standard OpenAI key never
 * crosses the server boundary; the browser receives only the scoped `ek_…`
 * value needed to establish its WebRTC connection.
 */
export async function POST(request: Request) {
  let body: SessionRequest
  try {
    body = (await request.json()) as SessionRequest
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const scope = body.scope === 'library' ? 'library' : 'document'
  const documentId = body.documentId?.trim() || null
  if (scope === 'document' && !documentId) {
    return Response.json({ error: 'A document is required.' }, { status: 400 })
  }

  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    return Response.json(
      { error: 'OPENAI_API_KEY is not configured on the server.' },
      { status: 500 },
    )
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return Response.json(
      { error: 'Sign in to use Docsmith voice mode.' },
      { status: 401 },
    )
  }

  const admin = createAdminClient()
  const access =
    scope === 'library'
      ? { canEdit: false, editorEngine: 'regions' as const }
      : await resolveDocumentRealtimeAccess(admin, documentId!, {
          userId: user.id,
          email: user.email,
          isSystemAdmin: isAdmin(user),
          ssoProviderId: ssoProviderId(user),
        })
  if ('exists' in access && !access.exists) {
    return Response.json({ error: 'Document not found.' }, { status: 404 })
  }
  if ('canView' in access && !access.canView) {
    return Response.json(
      { error: 'You do not have access to this document.' },
      { status: 403 },
    )
  }

  // One voice connection consumes the same flat allowance as one Docsmith
  // chat turn. The Realtime API enforces its own audio/token rate limits.
  const gate = await checkAndDebitCredits(
    admin,
    user.id,
    'chat',
    documentId ?? undefined,
  )
  if (!gate.ok) {
    return Response.json(
      {
        error: `Out of AI credits (${gate.used}/${gate.allowance} used). Upgrade at /pricing to keep going.`,
      },
      { status: 402 },
    )
  }

  // OpenAI recommends a stable, privacy-preserving safety identifier for
  // end-user applications. Binding it while minting the secret means the
  // browser does not need to send a user identifier to OpenAI itself.
  const safetyIdentifier = createHash('sha256')
    .update(`docsmith:${user.id}`)
    .digest('hex')

  const upstream = await fetch(
    'https://api.openai.com/v1/realtime/client_secrets',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'OpenAI-Safety-Identifier': safetyIdentifier,
      },
      body: JSON.stringify({
        session: {
          type: 'realtime',
          model: REALTIME_MODEL,
          audio: {
            input: {
              noise_reduction: { type: 'near_field' },
              transcription: { model: 'gpt-4o-mini-transcribe' },
              turn_detection: {
                type: 'semantic_vad',
                eagerness: 'medium',
                // The browser waits for the completed transcript, then
                // chooses whether this is conversation or an authorized
                // document mutation and creates the response with the
                // appropriate enforced tool policy.
                create_response: false,
                interrupt_response: true,
              },
            },
            output: { voice: 'marin' },
          },
        },
      }),
      cache: 'no-store',
    },
  )

  const payload = (await upstream.json().catch(() => ({}))) as {
    value?: string
    expires_at?: number
    error?: { message?: string }
  }
  if (!upstream.ok || !payload.value) {
    console.error(
      '[docsmith-realtime] client-secret request failed:',
      upstream.status,
      payload.error?.message || 'Unknown OpenAI error',
    )
    return Response.json(
      { error: 'Docsmith could not start a voice session. Please try again.' },
      { status: 502 },
    )
  }

  return Response.json(
    {
      clientSecret: payload.value,
      expiresAt: payload.expires_at ?? null,
      model: REALTIME_MODEL,
      canEdit: access.canEdit,
      editorEngine: access.editorEngine,
      scope,
    },
    {
      headers: {
        'Cache-Control': 'no-store, private',
      },
    },
  )
}

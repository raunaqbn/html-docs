import { redirect } from 'next/navigation'
import { FileText, ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  issueAuthorizationCode,
  validateAuthorizationRequest,
} from '@/lib/oauth-server'

type Query = Record<string, string | string[] | undefined>

function value(query: Query, key: string): string {
  const found = query[key]
  return Array.isArray(found) ? found[0] || '' : found || ''
}

function callbackUrl(redirectUri: string, params: Record<string, string | undefined>) {
  const url = new URL(redirectUri)
  for (const [key, entry] of Object.entries(params)) if (entry) url.searchParams.set(key, entry)
  return url.toString()
}

async function approve(form: FormData) {
  'use server'
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect('/auth/login')
  const input = {
    clientId: String(form.get('client_id') || ''),
    redirectUri: String(form.get('redirect_uri') || ''),
    responseType: String(form.get('response_type') || ''),
    codeChallenge: String(form.get('code_challenge') || ''),
    codeChallengeMethod: String(form.get('code_challenge_method') || ''),
    resource: String(form.get('resource') || ''),
    scope: String(form.get('scope') || ''),
  }
  const admin = createAdminClient()
  const validated = await validateAuthorizationRequest(admin, input)
  const code = await issueAuthorizationCode(admin, {
    userId: data.user.id,
    clientId: input.clientId,
    redirectUri: input.redirectUri,
    codeChallenge: input.codeChallenge,
    resource: validated.resource,
    scope: validated.scope,
  })
  redirect(callbackUrl(input.redirectUri, { code, state: String(form.get('state') || '') }))
}

async function deny(form: FormData) {
  'use server'
  const input = {
    clientId: String(form.get('client_id') || ''),
    redirectUri: String(form.get('redirect_uri') || ''),
    responseType: String(form.get('response_type') || ''),
    codeChallenge: String(form.get('code_challenge') || ''),
    codeChallengeMethod: String(form.get('code_challenge_method') || ''),
    resource: String(form.get('resource') || ''),
    scope: String(form.get('scope') || ''),
  }
  await validateAuthorizationRequest(createAdminClient(), input)
  redirect(
    callbackUrl(input.redirectUri, {
      error: 'access_denied',
      error_description: 'The user denied the authorization request.',
      state: String(form.get('state') || ''),
    }),
  )
}

export default async function OAuthAuthorizePage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams
  const currentPath = `/oauth/authorize?${new URLSearchParams(
    Object.fromEntries(Object.entries(query).flatMap(([key, entry]) => {
      const first = Array.isArray(entry) ? entry[0] : entry
      return first ? [[key, first]] : []
    })),
  )}`
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect(`/auth/login?redirect=${encodeURIComponent(currentPath)}`)

  const input = {
    clientId: value(query, 'client_id'),
    redirectUri: value(query, 'redirect_uri'),
    responseType: value(query, 'response_type'),
    codeChallenge: value(query, 'code_challenge'),
    codeChallengeMethod: value(query, 'code_challenge_method'),
    resource: value(query, 'resource'),
    scope: value(query, 'scope'),
  }
  let validated: Awaited<ReturnType<typeof validateAuthorizationRequest>>
  try {
    validated = await validateAuthorizationRequest(createAdminClient(), input)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'invalid_request'
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
        <div className="max-w-md rounded-xl border bg-background p-6"><h1 className="font-semibold">Invalid authorization request</h1><p className="mt-2 text-sm text-muted-foreground">{message}</p></div>
      </main>
    )
  }

  const hidden = {
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: input.responseType,
    code_challenge: input.codeChallenge,
    code_challenge_method: input.codeChallengeMethod,
    resource: validated.resource,
    scope: validated.scope,
    state: value(query, 'state'),
  }
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 px-4 py-12">
      <section className="w-full max-w-md rounded-2xl border bg-background p-7 shadow-xl" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-center gap-2 text-sm font-semibold"><FileText className="size-5 text-accent" /> HTML Docs</div>
        <div className="mt-8 text-center">
          {validated.client.logo_uri ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={validated.client.logo_uri} alt="" className="mx-auto mb-4 size-12 rounded-xl" />
          ) : <ShieldCheck className="mx-auto mb-4 size-11 text-accent" />}
          <h1 className="text-xl font-semibold">Connect {validated.client.client_name}</h1>
          <p className="mt-2 text-sm text-muted-foreground">Signed in as {data.user.email}</p>
        </div>
        <div className="mt-6 rounded-xl border p-4 text-sm" style={{ borderColor: 'var(--border)' }}>
          <p className="font-medium">This connector will be able to:</p>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-muted-foreground">
            <li>Search and read documents you can access</li>
            <li>Create private documents and meeting notes</li>
            <li>Edit blocks, add comments, and restore versions when you approve a tool call</li>
          </ul>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          {[deny, approve].map((action, index) => (
            <form action={action} key={index}>
              {Object.entries(hidden).map(([name, entry]) => <input key={name} type="hidden" name={name} value={entry} />)}
              <button className={index === 0 ? 'w-full rounded-lg border px-4 py-2.5 text-sm font-semibold hover:bg-muted' : 'w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground'}>
                {index === 0 ? 'Cancel' : 'Allow'}
              </button>
            </form>
          ))}
        </div>
      </section>
    </main>
  )
}

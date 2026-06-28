'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export type FeedbackKind = 'bug' | 'idea' | 'other'

/**
 * Submit an in-app feedback / bug report. Open to everyone (signed-in or
 * anonymous). Best-effort: a storage failure returns false but never
 * throws into the UI. See scripts/sql/feedback.sql.
 */
export async function submitFeedback(input: {
  kind: FeedbackKind
  message: string
  documentId?: string | null
  path?: string | null
  userAgent?: string | null
}): Promise<boolean> {
  const message = input.message?.trim()
  if (!message) return false
  // Bound the stored size — the textarea is small, but guard anyway.
  const bounded = message.slice(0, 4000)

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const admin = createAdminClient()
  const { error } = await admin.from('feedback').insert({
    kind: input.kind,
    message: bounded,
    document_id: input.documentId ?? null,
    path: input.path?.slice(0, 1000) ?? null,
    user_id: user?.id ?? null,
    user_email: user?.email ?? null,
    user_agent: input.userAgent?.slice(0, 500) ?? null,
  })

  if (error) {
    console.error('[feedback] submit error:', error)
    return false
  }
  return true
}

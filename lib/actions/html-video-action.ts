'use server'

import { generateAndInsertHtmlVideoForUser } from '@/lib/actions/html-video'
import { createClient } from '@/lib/supabase/server'
import type {
  GenerateHtmlVideoInput,
  GenerateHtmlVideoResult,
} from '@/lib/actions/html-video'

/** Session-authenticated adapter used by the document editor. */
export async function generateAndInsertHtmlVideo(
  input: GenerateHtmlVideoInput,
): Promise<GenerateHtmlVideoResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Sign in to generate videos.')
  return generateAndInsertHtmlVideoForUser(input, user.id)
}

'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function saveCourseProgressAction(input: {
  courseId: string
  lessonId: string
  completed: boolean
  progress: number
  lastPositionMs?: number
}) {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return { stored: false }
  const admin = createAdminClient()
  const { data: course } = await admin.from('courses').select('owner_id, visibility').eq('id', input.courseId).maybeSingle()
  if (!course || (course.visibility === 'private' && course.owner_id !== user.id)) throw new Error('Course not found.')
  const { error } = await admin.from('course_progress').upsert({
    course_id: input.courseId,
    lesson_id: input.lessonId,
    user_id: user.id,
    completed: input.completed,
    progress: Math.max(0, Math.min(1, input.progress)),
    last_position_ms: Math.max(0, Math.round(input.lastPositionMs ?? 0)),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'course_id,lesson_id,user_id' })
  if (error) throw new Error(`Could not save course progress: ${error.message}`)
  return { stored: true }
}

export async function saveCourseCheckAttemptAction(input: {
  courseId: string
  lessonId: string
  checkId: string
  answer: number
  correct: boolean
}) {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return { stored: false }
  const admin = createAdminClient()
  const { error } = await admin.from('course_check_attempts').insert({
    course_id: input.courseId,
    lesson_id: input.lessonId,
    user_id: user.id,
    check_id: input.checkId,
    answer: input.answer,
    correct: input.correct,
  })
  if (error) throw new Error(`Could not save check attempt: ${error.message}`)
  return { stored: true }
}

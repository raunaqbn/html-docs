import { notFound, redirect } from 'next/navigation'
import { courseProjectSchema } from '@html-docs/html-video/course'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { CourseLearningPreview } from '@/components/course-learning-preview'

export const dynamic = 'force-dynamic'

export default async function CoursePreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) redirect(`/auth/login?redirect=${encodeURIComponent(`/courses/${id}`)}`)
  const admin = createAdminClient()
  const { data: course } = await admin.from('courses').select('*').eq('id', id).maybeSingle()
  if (!course || course.owner_id !== user.id) notFound()
  const parsed = courseProjectSchema.safeParse(course.project)
  if (!parsed.success) notFound()
  const { data: lessons } = await admin
    .from('course_lessons')
    .select('id, logical_id, document_id, composition_id')
    .eq('course_id', id)
    .order('module_position')
    .order('lesson_position')
  const compositionIds = (lessons ?? []).flatMap((lesson) => lesson.composition_id ? [lesson.composition_id] : [])
  const [{ data: videos }, { data: progress }] = await Promise.all([
    compositionIds.length
      ? admin.from('video_compositions').select('id, share_code').in('id', compositionIds).eq('status', 'ready')
      : Promise.resolve({ data: [] as Array<{ id: string; share_code: string }> }),
    admin.from('course_progress').select('lesson_id, completed').eq('course_id', id).eq('user_id', user.id).eq('completed', true),
  ])
  return (
    <CourseLearningPreview
      courseId={id}
      project={parsed.data}
      lessons={lessons ?? []}
      videoShares={Object.fromEntries((videos ?? []).map((video) => [video.id, video.share_code]))}
      initialCompleted={(progress ?? []).flatMap((item) => {
        const lesson = (lessons ?? []).find((candidate) => candidate.id === item.lesson_id)
        return lesson ? [lesson.logical_id] : []
      })}
      ownerView
    />
  )
}

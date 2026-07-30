import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { courseProjectSchema } from '@html-docs/html-video/course'
import { createAdminClient } from '@/lib/supabase/admin'
import { CourseLearningPreview } from '@/components/course-learning-preview'
import { JsonLd } from '@/components/seo/json-ld'
import { SITE_URL, createPageMetadata } from '@/lib/seo'

export const revalidate = 300

async function loadCourse(code: string) {
  if (!/^[a-f0-9]{10}$/i.test(code)) return null
  const admin = createAdminClient()
  const { data: course } = await admin
    .from('courses')
    .select('*')
    .eq('share_code', code.toLowerCase())
    .eq('status', 'published')
    .in('visibility', ['public', 'unlisted'])
    .maybeSingle()
  if (!course) return null
  const parsed = courseProjectSchema.safeParse(course.project)
  if (!parsed.success) return null
  const { data: lessons } = await admin
    .from('course_lessons')
    .select('id, logical_id, document_id, composition_id')
    .eq('course_id', course.id)
    .order('module_position')
    .order('lesson_position')
  const compositionIds = (lessons ?? []).flatMap((lesson) => lesson.composition_id ? [lesson.composition_id] : [])
  const documentIds = (lessons ?? []).flatMap((lesson) => lesson.document_id ? [lesson.document_id] : [])
  const [{ data: videos }, { data: documents }] = await Promise.all([
    compositionIds.length
      ? admin.from('video_compositions').select('id, share_code').in('id', compositionIds).eq('status', 'ready')
      : Promise.resolve({ data: [] as Array<{ id: string; share_code: string }> }),
    documentIds.length
      ? admin.from('documents').select('id, share_code').in('id', documentIds)
      : Promise.resolve({ data: [] as Array<{ id: string; share_code: string }> }),
  ])
  return {
    course,
    project: parsed.data,
    lessons: lessons ?? [],
    videoShares: Object.fromEntries((videos ?? []).map((video) => [video.id, video.share_code])),
    documentShares: Object.fromEntries((documents ?? []).map((document) => [document.id, document.share_code])),
  }
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params
  const value = await loadCourse(code)
  if (!value) {
    return {
      title: 'Course — HTML Docs',
      robots: { index: false, follow: false, noarchive: true },
    }
  }
  return createPageMetadata({
    title: `${value.course.title} — HTML Docs`,
    description: value.course.description,
    path: `/c/${code}`,
    keywords: [value.course.title, value.course.audience, 'HTML course'],
    noIndex: value.course.visibility !== 'public',
  })
}

export default async function PublishedCoursePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const value = await loadCourse(code)
  if (!value) notFound()
  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'Course',
          name: value.course.title,
          description: value.course.description,
          url: `${SITE_URL}/c/${code}`,
          provider: {
            '@type': 'Organization',
            name: 'HTML Docs',
            url: SITE_URL,
          },
          educationalLevel: value.course.depth,
          audience: {
            '@type': 'Audience',
            audienceType: value.course.audience,
          },
          inLanguage: 'en-US',
        }}
      />
      <CourseLearningPreview
        courseId={value.course.id}
        project={value.project}
        lessons={value.lessons}
        videoShares={value.videoShares}
        documentShares={value.documentShares}
      />
    </>
  )
}

import Link from 'next/link'
import { ArrowRight, BookOpen, Film, Play, Settings2 } from 'lucide-react'
import { SkillGuideChip } from '@/components/dashboard/skill-guide-chip'

export interface DashboardCourse {
  id: string
  title: string
  description: string
  status: string
  visibility: string
  updated_at: string
}

export interface DashboardVideo {
  id: string
  share_code: string
  title: string
  status: string
  duration_ms: number
  width: number
  height: number
  updated_at: string
}

function EmptyCreation({ kind }: { kind: 'course' | 'video' }) {
  const isCourse = kind === 'course'
  const Icon = isCourse ? BookOpen : Film
  return (
    <div className="rounded-2xl border border-border bg-card p-12 text-center">
      <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-full bg-muted">
        <Icon className="size-8 text-muted-foreground" />
      </div>
      <h3 className="mb-2 text-lg font-medium">No {isCourse ? 'courses' : 'videos'} yet</h3>
      <p className="mx-auto max-w-sm text-sm text-muted-foreground">
        {isCourse
          ? 'Courses you create from source material will appear here.'
          : 'Videos you create from a page or as a standalone project will appear here.'}
      </p>
      {isCourse && (
        <div className="mt-6 flex flex-col items-center justify-center gap-2 sm:flex-row">
          <Link
            href="/courses/create"
            className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep"
          >
            How to create a course <ArrowRight className="size-4" />
          </Link>
          <Link
            href="/showcase"
            className="inline-flex items-center rounded-lg border border-border px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
          >
            Browse examples
          </Link>
        </div>
      )}
    </div>
  )
}

export function CoursesList({ courses }: { courses: DashboardCourse[] }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="eyebrow mb-1">Courses</p>
          <p className="text-sm text-muted-foreground">{courses.length} {courses.length === 1 ? 'course' : 'courses'}</p>
        </div>
        <SkillGuideChip artifact="courses" />
      </div>
      {courses.length === 0 ? <EmptyCreation kind="course" /> : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <Link key={course.id} href={`/courses/${course.id}`} className="group rounded-xl border border-border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-md">
              <div className="mb-5 flex items-center justify-between">
                <span className="flex size-10 items-center justify-center rounded-lg bg-accent/10"><BookOpen className="size-5 text-accent" /></span>
                <span className="rounded-full bg-muted px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{course.status}</span>
              </div>
              <h3 className="truncate font-serif text-lg font-semibold group-hover:text-accent">{course.title}</h3>
              <p className="mt-1 line-clamp-2 min-h-10 text-sm text-muted-foreground">{course.description || 'Course preview'}</p>
              <p className="mt-4 text-xs capitalize text-muted-foreground">{course.visibility} · Updated {new Date(course.updated_at).toLocaleDateString()}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

export function VideosList({ videos }: { videos: DashboardVideo[] }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="eyebrow mb-1">Videos</p>
          <p className="text-sm text-muted-foreground">{videos.length} {videos.length === 1 ? 'video' : 'videos'}</p>
        </div>
        <SkillGuideChip artifact="videos" />
      </div>
      {videos.length === 0 ? <EmptyCreation kind="video" /> : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {videos.map((video) => {
            const isReady = video.status === 'ready'
            const minutes = Math.max(1, Math.round(video.duration_ms / 60_000))
            return (
              <div key={video.id} className="rounded-xl border border-border bg-card p-5">
                <div className="mb-5 flex items-center justify-between">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-accent/10"><Film className="size-5 text-accent" /></span>
                  <span className="rounded-full bg-muted px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{video.status}</span>
                </div>
                <h3 className="truncate font-serif text-lg font-semibold">{video.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{minutes} min · {video.width}×{video.height}</p>
                <div className="mt-5 flex gap-2">
                  {isReady && <Link href={`/v/${video.share_code}`} className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3 py-2 text-xs font-semibold text-background"><Play className="size-3.5" /> Play</Link>}
                  <Link href={`/videos/${video.id}/studio`} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-muted"><Settings2 className="size-3.5" /> Studio</Link>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

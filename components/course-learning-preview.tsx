'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { ArrowRight, BookOpen, Check, CheckCircle2, Circle, Film, LockKeyhole, Play, RotateCcw } from 'lucide-react'
import type { CourseProject } from '@html-docs/html-video/course'
import { saveCourseCheckAttemptAction, saveCourseProgressAction } from '@/lib/actions/course-progress'

interface LessonRecord {
  id: string
  logical_id: string
  document_id: string | null
  composition_id: string | null
}

interface CourseLearningPreviewProps {
  courseId: string
  project: CourseProject
  lessons: LessonRecord[]
  videoShares: Record<string, string>
  documentShares?: Record<string, string>
  initialCompleted?: string[]
  ownerView?: boolean
}

export function CourseLearningPreview(props: CourseLearningPreviewProps) {
  const localKey = `html-course-progress:${props.courseId}`
  const [completed, setCompleted] = useState<Set<string>>(new Set(props.initialCompleted ?? []))
  const [activeLesson, setActiveLesson] = useState(props.project.modules[0]?.lessons[0]?.id ?? '')
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [isPending, startTransition] = useTransition()
  const lessonRows = useMemo(() => new Map(props.lessons.map((lesson) => [lesson.logical_id, lesson])), [props.lessons])
  const allLessons = props.project.modules.flatMap((module) => module.lessons)
  const active = allLessons.find((lesson) => lesson.id === activeLesson) ?? allLessons[0]
  const completedPercent = allLessons.length ? Math.round(completed.size / allLessons.length * 100) : 0

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const stored = JSON.parse(localStorage.getItem(localKey) || '[]') as string[]
        setCompleted((current) => new Set([...current, ...stored]))
      } catch {
        // Ignore corrupt local learner state.
      }
    }, 0)
    return () => window.clearTimeout(timer)
  }, [localKey])

  function markComplete(lessonId: string) {
    const next = new Set(completed)
    next.add(lessonId)
    setCompleted(next)
    localStorage.setItem(localKey, JSON.stringify([...next]))
    const row = lessonRows.get(lessonId)
    if (row) startTransition(async () => {
      await saveCourseProgressAction({ courseId: props.courseId, lessonId: row.id, completed: true, progress: 1 })
    })
  }

  if (!active) return null
  const activeRow = lessonRows.get(active.id)
  const videoCode = active.compositionId ? props.videoShares[active.compositionId] : activeRow?.composition_id ? props.videoShares[activeRow.composition_id] : undefined

  return (
    <div className="min-h-screen bg-[#f7f5ef] text-[#17201d]">
      <header className="border-b border-[#17201d]/10 bg-[#17201d] px-5 py-5 text-white lg:px-10">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.22em] text-[#b7dfc9]">{props.ownerView ? 'Private course preview' : 'HTML Docs course'}</p>
            <h1 className="text-xl font-semibold tracking-tight">{props.project.title}</h1>
          </div>
          <div className="flex-1" />
          <div className="min-w-48">
            <div className="mb-1 flex justify-between text-[10px] text-white/55"><span>Your progress</span><span>{completedPercent}%</span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/12"><div className="h-full rounded-full bg-[#9ee6b9] transition-all" style={{ width: `${completedPercent}%` }} /></div>
          </div>
          {props.ownerView && <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1 text-xs text-white/70"><LockKeyhole className="h-3.5 w-3.5" /> Not public</span>}
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="border-r border-[#17201d]/10 p-5 lg:min-h-[calc(100vh-89px)]">
          <div className="mb-6">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#48635a]">Course outcome</p>
            <p className="text-sm leading-relaxed text-[#48635a]">{props.project.description}</p>
          </div>
          <nav className="space-y-5">
            {props.project.modules.map((module, moduleIndex) => (
              <section key={module.id}>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[.18em] text-[#72867f]">Module {moduleIndex + 1} · {module.title}</p>
                <div className="space-y-1">
                  {module.lessons.map((lesson) => (
                    <button key={lesson.id} onClick={() => setActiveLesson(lesson.id)} className={`flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left text-sm transition ${active.id === lesson.id ? 'bg-white shadow-sm ring-1 ring-[#17201d]/8' : 'hover:bg-white/60'}`}>
                      {completed.has(lesson.id) ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#23834f]" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[#9aa9a3]" />}
                      <span>{lesson.title}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </nav>
        </aside>

        <article className="min-w-0 p-5 sm:p-8 lg:p-12">
          <div className="mx-auto max-w-4xl">
            <div className="mb-7 flex items-start gap-5">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#dcefe3] text-[#245b3b]"><BookOpen className="h-5 w-5" /></div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#678078]">Lesson</p>
                <h2 className="text-3xl font-semibold tracking-[-.035em] sm:text-4xl">{active.title}</h2>
                <p className="mt-2 text-base leading-relaxed text-[#53665f]">{active.summary}</p>
              </div>
            </div>

            {videoCode ? (
              <div className="mb-9 overflow-hidden rounded-2xl bg-black shadow-xl">
                <iframe title={`${active.title} video`} src={`/v/${videoCode}?embed=1`} allow="fullscreen; autoplay" className="aspect-video w-full border-0" />
              </div>
            ) : (
              <div className="mb-9 grid aspect-video place-items-center rounded-2xl border border-dashed border-[#17201d]/20 bg-[#ebe9e1] text-center text-[#6b7772]">
                <div><Film className="mx-auto mb-3 h-7 w-7" /><p className="text-sm font-medium">Lesson video is waiting for its first private render.</p></div>
              </div>
            )}

            <section className="mb-10 grid gap-4 sm:grid-cols-2">
              {active.objectives.map((objective, index) => (
                <div key={objective} className="rounded-2xl border border-[#17201d]/10 bg-white p-5 shadow-sm">
                  <span className="mb-3 grid h-7 w-7 place-items-center rounded-full bg-[#f0c87b] text-xs font-bold">{index + 1}</span>
                  <p className="text-sm font-medium leading-relaxed">{objective}</p>
                </div>
              ))}
            </section>

            {activeRow?.document_id && (
              <a href={props.ownerView ? `/documents/${activeRow.document_id}` : props.documentShares?.[activeRow.document_id] ? `/s/${props.documentShares[activeRow.document_id]}?present=1` : '#'} className="mb-10 flex items-center justify-between rounded-2xl bg-[#17201d] p-5 text-white transition hover:bg-[#25342f]">
                <span><strong className="block text-sm">Read the detailed lesson</strong><span className="text-xs text-white/55">Sources, diagrams, transcript, and reference prose</span></span>
                <ArrowRight className="h-5 w-5" />
              </a>
            )}

            <section className="border-t border-[#17201d]/10 pt-9">
              <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#678078]">Knowledge check</p>
              <h3 className="mt-2 text-2xl font-semibold tracking-tight">Make the model stick</h3>
              <div className="mt-6 space-y-6">
                {active.checks.map((check, checkIndex) => {
                  const selected = answers[check.id]
                  const submitted = selected != null
                  const correct = selected === check.answer
                  return (
                    <div key={check.id} className="rounded-2xl border border-[#17201d]/10 bg-white p-5">
                      <p className="mb-4 text-sm font-semibold">{checkIndex + 1}. {check.prompt}</p>
                      <div className="space-y-2">
                        {check.choices.map((choice, choiceIndex) => (
                          <button
                            key={choice}
                            disabled={submitted}
                            onClick={() => {
                              setAnswers((current) => ({ ...current, [check.id]: choiceIndex }))
                              if (activeRow) startTransition(async () => {
                                await saveCourseCheckAttemptAction({ courseId: props.courseId, lessonId: activeRow.id, checkId: check.id, answer: choiceIndex, correct: choiceIndex === check.answer })
                              })
                            }}
                            className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm ${submitted && choiceIndex === check.answer ? 'border-[#3f9b65] bg-[#e8f5ed]' : submitted && choiceIndex === selected ? 'border-[#c75e58] bg-[#fbefee]' : 'border-[#17201d]/10 hover:bg-[#f7f5ef]'}`}
                          >
                            <span className="grid h-6 w-6 place-items-center rounded-full border border-current/20 text-xs">{String.fromCharCode(65 + choiceIndex)}</span>{choice}
                          </button>
                        ))}
                      </div>
                      {submitted && <p className={`mt-3 text-xs leading-relaxed ${correct ? 'text-[#267147]' : 'text-[#9b4a46]'}`}><strong>{correct ? 'Correct. ' : 'Not quite. '}</strong>{check.explanation}</p>}
                    </div>
                  )
                })}
              </div>
            </section>

            <div className="mt-9 flex flex-wrap items-center gap-3 border-t border-[#17201d]/10 pt-7">
              <button disabled={isPending || completed.has(active.id)} onClick={() => markComplete(active.id)} className="inline-flex items-center gap-2 rounded-full bg-[#23834f] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                <Check className="h-4 w-4" /> {completed.has(active.id) ? 'Lesson complete' : 'Mark complete'}
              </button>
              {completed.has(active.id) && <button onClick={() => {
                const next = new Set(completed)
                next.delete(active.id)
                setCompleted(next)
                localStorage.setItem(localKey, JSON.stringify([...next]))
              }} className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm text-[#53665f] hover:bg-white"><RotateCcw className="h-4 w-4" /> Review again</button>}
              {videoCode && <a href={`/v/${videoCode}`} className="ml-auto inline-flex items-center gap-2 text-sm font-medium text-[#245b3b]"><Play className="h-4 w-4 fill-current" /> Open video player</a>}
            </div>
          </div>
        </article>
      </main>
    </div>
  )
}

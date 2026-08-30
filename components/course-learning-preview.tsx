'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { ArrowLeft, BookOpen, Check, CheckCircle2, Circle, ExternalLink, Film, LockKeyhole, Play, RotateCcw } from 'lucide-react'
import type { CourseLesson, CourseProject } from '@html-docs/html-video/course'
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

type LessonReference = NonNullable<CourseLesson['reference']>
type ReferenceDiagram = LessonReference['diagrams'][number]

function wrapDiagramLabel(label: string): string[] {
  const words = label.split(/\s+/)
  if (words.length === 1) return [label]
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    if (`${current} ${word}`.trim().length <= 16 || lines.length === 1) {
      current = `${current} ${word}`.trim()
    } else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines.slice(0, 2)
}

function LessonDiagram({ diagram }: { diagram: ReferenceDiagram }) {
  const markerId = `arrow-${diagram.id}`
  const nodeIndex = new Map(diagram.nodes.map((node, index) => [node.id, index]))
  const step = diagram.nodes.length > 1 ? 820 / (diagram.nodes.length - 1) : 0
  const nodeWidth = Math.max(108, Math.min(154, step - 24))
  const nodeX = (index: number) => 90 + index * step

  return (
    <figure className="border-y border-[#17201d]/12 py-7">
      <div className="mb-5 max-w-3xl">
        <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#678078]">Explanatory diagram</p>
        <h4 className="mt-2 text-xl font-semibold tracking-tight">{diagram.title}</h4>
        <p className="mt-2 text-sm leading-6 text-[#53665f]">{diagram.caption}</p>
      </div>
      <div className="overflow-x-auto pb-2">
        <svg
          viewBox="0 0 1000 260"
          role="img"
          aria-label={`${diagram.title}. ${diagram.caption}`}
          className="min-w-[720px]"
        >
          <defs>
            <marker id={markerId} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0 0L8 4L0 8Z" fill="#698174" />
            </marker>
          </defs>
          <rect x="20" y="22" width="960" height="202" rx="28" fill="#eef0e7" stroke="#d2d8cd" />
          {diagram.edges.map((edge) => {
            const fromIndex = nodeIndex.get(edge.from)
            const toIndex = nodeIndex.get(edge.to)
            if (fromIndex == null || toIndex == null) return null
            const fromX = nodeX(fromIndex)
            const toX = nodeX(toIndex)
            const reverse = toIndex <= fromIndex
            const path = reverse
              ? `M ${fromX} 150 C ${fromX} 44, ${toX} 44, ${toX} 106`
              : `M ${fromX + nodeWidth / 2} 136 L ${toX - nodeWidth / 2 - 8} 136`
            const labelX = reverse ? (fromX + toX) / 2 : (fromX + toX) / 2
            const labelY = reverse ? 55 : 118
            return (
              <g key={`${edge.from}-${edge.to}`}>
                <path d={path} fill="none" stroke="#698174" strokeWidth="2" markerEnd={`url(#${markerId})`} />
                {edge.label && (
                  <text x={labelX} y={labelY} textAnchor="middle" fill="#53665f" fontSize="11" fontWeight="700">
                    {edge.label.toUpperCase()}
                  </text>
                )}
              </g>
            )
          })}
          {diagram.nodes.map((node, index) => {
            const x = nodeX(index)
            const lines = wrapDiagramLabel(node.label)
            const active = index === diagram.nodes.length - 1
            return (
              <g key={node.id}>
                <rect
                  x={x - nodeWidth / 2}
                  y="104"
                  width={nodeWidth}
                  height="66"
                  rx="14"
                  fill={active ? '#dff2a1' : '#ffffff'}
                  stroke={active ? '#6f8925' : '#aab8ae'}
                  strokeWidth={active ? 2 : 1}
                />
                <text x={x} y={lines.length === 1 ? 142 : 133} textAnchor="middle" fill="#17201d" fontSize="13" fontWeight="700">
                  {lines.map((line, lineIndex) => (
                    <tspan key={line} x={x} dy={lineIndex === 0 ? 0 : 17}>{line}</tspan>
                  ))}
                </text>
                <text x={x} y="194" textAnchor="middle" fill="#74857e" fontSize="10" fontWeight="700">
                  {String(index + 1).padStart(2, '0')}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
      <ol className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {diagram.nodes.map((node, index) => node.detail && (
          <li key={node.id} className="grid grid-cols-[28px_1fr] gap-3 text-sm leading-6 text-[#53665f]">
            <span className="font-mono text-xs font-bold text-[#718329]">{String(index + 1).padStart(2, '0')}</span>
            <span><strong className="text-[#17201d]">{node.label}.</strong> {node.detail}</span>
          </li>
        ))}
      </ol>
    </figure>
  )
}

function LessonReferenceContent({ reference }: { reference: LessonReference }) {
  return (
    <div className="mt-12 space-y-14">
      <section>
        <div className="mb-7 max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#678078]">Build the mental model</p>
          <h3 className="mt-2 text-3xl font-semibold tracking-[-.035em]">See the mechanism before memorizing the code.</h3>
          <p className="mt-3 text-base leading-7 text-[#53665f]">{reference.preflight}</p>
        </div>
        <div className="space-y-10">
          {reference.diagrams.map((diagram) => <LessonDiagram key={diagram.id} diagram={diagram} />)}
        </div>
      </section>

      <section className="border-t border-[#17201d]/12 pt-10">
        <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#678078]">Why it works</p>
        <div className="mt-6 divide-y divide-[#17201d]/10 border-y border-[#17201d]/10">
          {reference.explanations.map((explanation, index) => (
            <article key={explanation.title} className="grid gap-4 py-7 md:grid-cols-[52px_220px_1fr]">
              <span className="font-mono text-xs font-bold text-[#718329]">{String(index + 1).padStart(2, '0')}</span>
              <h4 className="text-base font-semibold leading-6">{explanation.title}</h4>
              <p className="m-0 text-[15px] leading-7 text-[#53665f]">{explanation.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="border-t border-[#17201d]/12 pt-10">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#678078]">Implementation</p>
          <h3 className="mt-2 text-2xl font-semibold tracking-tight">{reference.code.title}</h3>
        </div>
        <div className="grid gap-7 lg:grid-cols-[1.15fr_.85fr]">
          <div className="overflow-hidden rounded-[18px] bg-[#111914] text-[#edf4e9]">
            <div className="border-b border-white/10 px-5 py-3 font-mono text-[10px] font-bold uppercase tracking-[.16em] text-[#dff2a1]">{reference.code.language}</div>
            <pre className="overflow-x-auto p-5 text-[13px] leading-6"><code>{reference.code.source}</code></pre>
          </div>
          <div>
            <h4 className="text-sm font-semibold">Build gate</h4>
            <ol className="mt-4 divide-y divide-[#17201d]/10 border-y border-[#17201d]/10">
              {reference.buildSteps.map((step, index) => (
                <li key={step} className="grid grid-cols-[32px_1fr] gap-3 py-4 text-sm leading-6">
                  <span className="font-mono text-xs font-bold text-[#718329]">{String(index + 1).padStart(2, '0')}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="border-t border-[#17201d]/12 pt-10">
        <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#8c5646]">Failure signatures</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {reference.failureModes.map((failure, index) => (
            <div key={failure} className="border-t-2 border-[#a96b57] bg-[#f3e7df] px-5 py-4 text-sm leading-6 text-[#593c33]">
              <span className="mr-2 font-mono text-xs font-bold">{String(index + 1).padStart(2, '0')}</span>
              {failure}
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-[#17201d]/12 pt-9">
        <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#678078]">Primary evidence</p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {reference.citations.map((citation) => (
            <li key={citation.url}>
              <a href={citation.url} target="_blank" rel="noreferrer" className="inline-flex items-start gap-2 text-sm font-medium text-[#245b3b] underline decoration-[#9cad61] underline-offset-4">
                {citation.label}<ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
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
          {props.ownerView && (
            <Link
              href="/documents?tab=courses"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dff2a1]"
            >
              <ArrowLeft className="size-4" />
              Library
            </Link>
          )}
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
        <aside className="min-w-0 border-b border-[#17201d]/10 p-4 lg:min-h-[calc(100vh-89px)] lg:border-r lg:border-b-0 lg:p-5">
          <div className="mb-6 hidden lg:block">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#48635a]">Course outcome</p>
            <p className="text-sm leading-relaxed text-[#48635a]">{props.project.description}</p>
          </div>
          <nav className="-mx-4 flex min-w-0 gap-2 overflow-x-auto px-4 pb-2 lg:mx-0 lg:block lg:space-y-5 lg:overflow-visible lg:px-0 lg:pb-0">
            {props.project.modules.map((module, moduleIndex) => (
              <section key={module.id} className="flex shrink-0 gap-2 lg:block">
                <p className="mb-2 hidden text-[10px] font-bold uppercase tracking-[.18em] text-[#72867f] lg:block">Module {moduleIndex + 1} · {module.title}</p>
                <div className="flex gap-2 lg:block lg:space-y-1">
                  {module.lessons.map((lesson) => (
                    <button key={lesson.id} onClick={() => setActiveLesson(lesson.id)} className={`flex w-[230px] shrink-0 items-start gap-2.5 rounded-xl p-2.5 text-left text-sm transition lg:w-full ${active.id === lesson.id ? 'bg-white shadow-sm ring-1 ring-[#17201d]/8' : 'hover:bg-white/60'}`}>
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

            <section className={`mb-10 grid gap-5 ${active.reference?.workshop ? 'xl:grid-cols-2' : ''}`}>
              {active.reference?.workshop && (
                <div>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#678078]">Primary workshop</p>
                    <a href={active.reference.workshop.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-[#245b3b]">
                      YouTube <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="overflow-hidden rounded-[18px] bg-black ring-1 ring-black/10">
                    <iframe
                      title={active.reference.workshop.title}
                      src={active.reference.workshop.embedUrl}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      referrerPolicy="strict-origin-when-cross-origin"
                      allowFullScreen
                      className="aspect-video w-full border-0"
                    />
                  </div>
                  <p className="mt-3 text-sm leading-6 text-[#53665f]">{active.reference.workshop.note}</p>
                </div>
              )}
              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[.16em] text-[#678078]">Narrated mechanism</p>
                {videoCode ? (
                  <div className="overflow-hidden rounded-[18px] bg-black ring-1 ring-black/10">
                    <iframe title={`${active.title} video`} src={`/v/${videoCode}?embed=1`} allow="fullscreen; autoplay" className="aspect-video w-full border-0" />
                  </div>
                ) : (
                  <div className="grid aspect-video place-items-center rounded-[18px] border border-dashed border-[#17201d]/20 bg-[#ebe9e1] text-center text-[#6b7772]">
                    <div><Film className="mx-auto mb-3 h-7 w-7" /><p className="text-sm font-medium">Lesson video is waiting for its first private render.</p></div>
                  </div>
                )}
                <p className="mt-3 text-sm leading-6 text-[#53665f]">Use this shorter explanation to trace the mechanism, implementation order, and failure checks.</p>
              </div>
            </section>

            <section className="mb-10 grid gap-4 sm:grid-cols-2">
              {active.objectives.map((objective, index) => (
                <div key={objective} className="rounded-2xl border border-[#17201d]/10 bg-white p-5 shadow-sm">
                  <span className="mb-3 grid h-7 w-7 place-items-center rounded-full bg-[#f0c87b] text-xs font-bold">{index + 1}</span>
                  <p className="text-sm font-medium leading-relaxed">{objective}</p>
                </div>
              ))}
            </section>

            {active.reference && <LessonReferenceContent reference={active.reference} />}

            <section className="mt-14 border-t border-[#17201d]/10 pt-9">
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

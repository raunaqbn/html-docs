'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import {
  Captions,
  CheckCircle2,
  ChevronRight,
  Clock3,
  MessageSquarePlus,
  MousePointer2,
  Pause,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Volume2,
  Waves,
} from 'lucide-react'
import type { VideoComposition } from '@html-docs/html-video/types'
import {
  createStudioEditRequestAction,
  rollbackStudioVersionAction,
  saveStudioOverrideAction,
  saveStudioSelectionAction,
} from '@/lib/actions/video-studio'

type Selection = {
  elementId: string
  sceneId: string
  text?: string
  bounds?: { x: number; y: number; width: number; height: number }
  timeMs?: number
}

interface VideoGuidedStudioProps {
  compositionId: string
  shareCode: string
  composition: VideoComposition
  playerDocument: string
  renderUrl?: string | null
  versions: Array<{ id: string; version: number; created_at: string; quality_report?: { score?: number } }>
  requests: Array<{ id: string; instruction: string; status: string; created_at: string }>
  overrides: Array<{ id: string; scene_id: string; element_id: string; properties: Record<string, unknown> }>
}

export function VideoGuidedStudio(props: VideoGuidedStudioProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const mediaRef = useRef<HTMLVideoElement>(null)
  const animationRef = useRef<number | null>(null)
  const [timeMs, setTimeMs] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [instruction, setInstruction] = useState('')
  const [status, setStatus] = useState('')
  const [isPending, startTransition] = useTransition()
  const [override, setOverride] = useState({ x: '', y: '', width: '', height: '', fontSize: '', color: '', opacity: '' })

  function seek(value: number) {
    setTimeMs(value)
    if (mediaRef.current) mediaRef.current.currentTime = value / 1000
    iframeRef.current?.contentWindow?.postMessage({ source: 'html-docs-player', type: 'seek', timeMs: value }, '*')
  }

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.data?.source !== 'html-video-runtime') return
      if (event.data.type === 'ready') seek(timeMs)
      if (event.data.type === 'selection' && event.data.elementId && event.data.sceneId) {
        const next: Selection = {
          elementId: event.data.elementId,
          sceneId: event.data.sceneId,
          text: event.data.text,
          bounds: event.data.bounds,
          timeMs,
        }
        setSelection(next)
        startTransition(async () => {
          await saveStudioSelectionAction(props.compositionId, next)
          setStatus(`Selected ${next.elementId}`)
        })
      }
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [props.compositionId, timeMs])

  useEffect(() => () => {
    if (animationRef.current != null) cancelAnimationFrame(animationRef.current)
  }, [])

  function tick() {
    const media = mediaRef.current
    if (!media || media.paused) return
    seek(media.currentTime * 1000)
    animationRef.current = requestAnimationFrame(tick)
  }

  async function togglePlay() {
    const media = mediaRef.current
    if (!media || !props.renderUrl) {
      setStatus('Upload a rendered master to preview narration against the live composition.')
      return
    }
    if (media.paused) {
      await media.play()
      setPlaying(true)
      animationRef.current = requestAnimationFrame(tick)
    } else {
      media.pause()
      setPlaying(false)
      if (animationRef.current != null) cancelAnimationFrame(animationRef.current)
    }
  }

  function createRequest() {
    if (!instruction.trim()) return
    startTransition(async () => {
      try {
        await createStudioEditRequestAction(props.compositionId, instruction, selection ?? undefined)
        setInstruction('')
        setStatus('Edit request queued for the local agent.')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Could not create request.')
      }
    })
  }

  function saveOverride() {
    if (!selection) return
    const properties = Object.fromEntries(
      Object.entries(override)
        .filter(([, value]) => value !== '')
        .map(([key, value]) => [key, key === 'color' ? value : Number(value)]),
    )
    startTransition(async () => {
      try {
        await saveStudioOverrideAction(props.compositionId, selection.sceneId, selection.elementId, properties)
        setStatus('Manual override saved. It will survive compatible regenerations.')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Could not save override.')
      }
    })
  }

  const activeScene = props.composition.scenes.find((scene, index) => {
    const last = index === props.composition.scenes.length - 1
    return timeMs >= scene.startMs && (last ? timeMs <= scene.startMs + scene.durationMs : timeMs < scene.startMs + scene.durationMs)
  })
  const words = useMemo(() => props.composition.captions?.words ?? [], [props.composition.captions?.words])
  const waveform = useMemo(() => Array.from({ length: 120 }, (_, index) => {
    const start = props.composition.durationMs * index / 120
    const end = props.composition.durationMs * (index + 1) / 120
    const density = words.filter((word) => word.startMs < end && word.endMs > start).length
    return Math.max(12, Math.min(100, 18 + density * 22 + ((index * 17) % 19)))
  }), [props.composition.durationMs, words])

  return (
    <div className="min-h-screen bg-[#090b11] text-[#f4f5f8]">
      <header className="flex flex-wrap items-center gap-4 border-b border-white/8 px-5 py-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-indigo-300">Guided Studio</p>
          <h1 className="text-lg font-semibold">{props.composition.title}</h1>
        </div>
        <span className="rounded-full border border-emerald-400/20 bg-emerald-400/8 px-2.5 py-1 text-xs text-emerald-300">Deterministic HTML</span>
        <span className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-white/55">
          v{props.versions[0]?.version ?? props.composition.authoring?.projectVersion ?? 1}
        </span>
        <div className="flex-1" />
        <a href={`/v/${props.shareCode}`} className="text-xs text-white/45 hover:text-white">Player</a>
      </header>

      <main className="grid min-h-[calc(100vh-65px)] grid-cols-1 xl:grid-cols-[300px_minmax(520px,1fr)_330px]">
        <aside className="border-r border-white/8 bg-white/[.018] p-4">
          <div className="mb-4 flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-indigo-300" /> Storyboard</div>
          <div className="space-y-2">
            {props.composition.scenes.map((scene, index) => {
              const cues = props.composition.narration?.cues.filter((cue) => cue.sceneId === scene.id) ?? []
              return (
                <button key={scene.id} onClick={() => seek(scene.startMs)} className={`w-full rounded-xl border p-3 text-left transition ${activeScene?.id === scene.id ? 'border-indigo-400/50 bg-indigo-400/10' : 'border-white/8 bg-white/[.025] hover:bg-white/[.05]'}`}>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-white/35">Scene {index + 1}</span>
                    <span className="text-[10px] tabular-nums text-white/35">{formatClock(scene.startMs)}</span>
                  </div>
                  <p className="text-sm font-medium">{scene.label ?? scene.id}</p>
                  {scene.teachingJob && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-indigo-200/65">{scene.teachingJob}</p>}
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/45">{cues.map((cue) => cue.text).join(' ') || 'Visual-only scene'}</p>
                  <div className="mt-2 flex items-center gap-2 text-[10px] text-white/35"><span>{scene.layout ?? 'custom'}</span><span>·</span><span>{cues.length} cues</span><span>·</span><span>{scene.evidenceIds?.length ?? 0} sources</span></div>
                </button>
              )
            })}
          </div>
        </aside>

        <section className="min-w-0 p-4 lg:p-6">
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl" style={{ aspectRatio: `${props.composition.width}/${props.composition.height}` }}>
            <iframe ref={iframeRef} title="Live composition preview" srcDoc={props.playerDocument} sandbox="allow-scripts" className="h-full w-full border-0" />
            {props.renderUrl && <video ref={mediaRef} src={props.renderUrl} className="hidden" preload="metadata" />}
          </div>
          <div className="mt-4 rounded-2xl border border-white/8 bg-[#10131c] p-4">
            <div className="mb-3 flex items-center gap-3">
              <button onClick={togglePlay} className="grid h-9 w-9 place-items-center rounded-full bg-white text-black">
                {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
              </button>
              <Volume2 className="h-4 w-4 text-white/35" />
              <span className="text-xs tabular-nums text-white/55">{formatClock(timeMs)} / {formatClock(props.composition.durationMs)}</span>
              <span className="flex-1" />
              <span className="text-xs text-white/35">{activeScene?.label}</span>
            </div>
            <div className="relative h-20 overflow-hidden rounded-xl bg-black/30 px-1">
              <div className="absolute inset-0 flex items-center gap-px px-1">
                {waveform.map((height, index) => <span key={index} className="flex-1 rounded-full bg-indigo-300/35" style={{ height: `${height}%` }} />)}
              </div>
              <div className="absolute inset-y-0 w-px bg-amber-300" style={{ left: `${timeMs / props.composition.durationMs * 100}%` }} />
              <input aria-label="Studio timeline" type="range" min={0} max={props.composition.durationMs} step={20} value={timeMs} onChange={(event) => seek(Number(event.target.value))} className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0" />
            </div>
            <div className="relative mt-2 h-10 rounded-lg bg-black/25">
              {props.composition.scenes.map((scene, index) => (
                <button key={scene.id} onClick={() => seek(scene.startMs)} title={scene.label} className={`absolute inset-y-1 rounded-md border text-[9px] font-medium ${index % 2 ? 'border-cyan-400/25 bg-cyan-400/10 text-cyan-200' : 'border-indigo-400/25 bg-indigo-400/10 text-indigo-200'}`} style={{ left: `${scene.startMs / props.composition.durationMs * 100}%`, width: `${scene.durationMs / props.composition.durationMs * 100}%` }}>
                  {scene.label}
                </button>
              ))}
            </div>
            <div className="relative mt-2 h-8 rounded-lg bg-black/25">
              {props.composition.captions?.groups.map((group) => (
                <button key={group.id} onClick={() => seek(group.startMs)} title={group.text} className="absolute inset-y-1 overflow-hidden rounded bg-white/10 px-1 text-left text-[8px] text-white/45" style={{ left: `${group.startMs / props.composition.durationMs * 100}%`, width: `${Math.max(.3, (group.endMs - group.startMs) / props.composition.durationMs * 100)}%` }}>
                  {group.text}
                </button>
              ))}
            </div>
          </div>
        </section>

        <aside className="border-l border-white/8 bg-white/[.018] p-4">
          <div className="mb-5 rounded-xl border border-white/8 bg-white/[.025] p-3">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><MousePointer2 className="h-4 w-4 text-amber-300" /> Selection</div>
            {selection ? (
              <>
                <p className="font-mono text-xs text-amber-200">{selection.elementId}</p>
                <p className="mt-1 text-[11px] text-white/40">{selection.sceneId} · {formatClock(selection.timeMs ?? 0)}</p>
                {selection.text && <p className="mt-2 line-clamp-3 text-xs text-white/60">{selection.text}</p>}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(['x', 'y', 'width', 'height', 'fontSize', 'opacity'] as const).map((key) => (
                    <label key={key} className="text-[10px] text-white/35">{key}
                      <input value={override[key]} onChange={(event) => setOverride((current) => ({ ...current, [key]: event.target.value }))} className="mt-1 w-full rounded-md border border-white/10 bg-black/25 px-2 py-1 text-xs text-white outline-none" />
                    </label>
                  ))}
                  <label className="col-span-2 text-[10px] text-white/35">color
                    <input value={override.color} onChange={(event) => setOverride((current) => ({ ...current, color: event.target.value }))} placeholder="#ffffff" className="mt-1 w-full rounded-md border border-white/10 bg-black/25 px-2 py-1 text-xs text-white outline-none" />
                  </label>
                </div>
                <button disabled={isPending} onClick={saveOverride} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-black disabled:opacity-50"><Save className="h-3.5 w-3.5" /> Save override</button>
              </>
            ) : <p className="text-xs leading-relaxed text-white/40">Click an element in the live preview. Stable <code>data-hv-id</code> values bridge the selection back to source.</p>}
          </div>

          <div className="mb-5 rounded-xl border border-white/8 bg-white/[.025] p-3">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><MessageSquarePlus className="h-4 w-4 text-indigo-300" /> Ask the agent</div>
            <textarea value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder="Make this causal diagram clearer…" className="min-h-24 w-full resize-y rounded-lg border border-white/10 bg-black/25 p-2.5 text-xs leading-relaxed outline-none placeholder:text-white/25 focus:border-indigo-400/40" />
            <button disabled={isPending || !instruction.trim()} onClick={createRequest} className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-400 px-3 py-2 text-xs font-semibold text-indigo-950 disabled:opacity-50">Queue change <ChevronRight className="h-3.5 w-3.5" /></button>
          </div>

          <div className="mb-5 rounded-xl border border-white/8 bg-white/[.025] p-3">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Captions className="h-4 w-4 text-cyan-300" /> Track health</div>
            <Metric icon={<Waves className="h-3.5 w-3.5" />} label="Timed words" value={String(words.length)} />
            <Metric icon={<Captions className="h-3.5 w-3.5" />} label="Caption groups" value={String(props.composition.captions?.groups.length ?? 0)} />
            <Metric icon={<Clock3 className="h-3.5 w-3.5" />} label="Scenes" value={String(props.composition.scenes.length)} />
          </div>

          <div className="rounded-xl border border-white/8 bg-white/[.025] p-3">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><RotateCcw className="h-4 w-4 text-white/50" /> Versions</div>
            <div className="space-y-1">
              {props.versions.map((version, index) => (
                <div key={version.id} className="flex items-center gap-2 rounded-lg px-2 py-2 text-xs hover:bg-white/[.04]">
                  {index === 0 ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> : <Clock3 className="h-3.5 w-3.5 text-white/25" />}
                  <span>Version {version.version}</span>
                  {version.quality_report?.score != null && <span className="text-white/35">{version.quality_report.score}/100</span>}
                  <span className="flex-1" />
                  {index > 0 && <button disabled={isPending} onClick={() => startTransition(async () => {
                    await rollbackStudioVersionAction(props.compositionId, version.id)
                    setStatus(`Rolled back to version ${version.version}.`)
                  })} className="text-white/35 hover:text-white">Restore</button>}
                </div>
              ))}
            </div>
          </div>
          {status && <p className="mt-3 rounded-lg bg-white/[.05] px-3 py-2 text-xs text-white/60">{status}</p>}
        </aside>
      </main>
    </div>
  )
}

function Metric(props: { icon: React.ReactNode; label: string; value: string }) {
  return <div className="flex items-center gap-2 border-t border-white/6 py-2 text-xs first:border-0"><span className="text-white/30">{props.icon}</span><span className="text-white/50">{props.label}</span><span className="flex-1" /><span className="font-medium">{props.value}</span></div>
}

function formatClock(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

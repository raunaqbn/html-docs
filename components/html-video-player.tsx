'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Captions,
  CaptionsOff,
  Download,
  Expand,
  ListVideo,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { VideoCaptionTrack, VideoChapter } from '@html-docs/html-video/types'

interface HtmlVideoPlayerProps {
  title: string
  videoUrl: string
  posterUrl?: string | null
  liveUrl?: string
  width: number
  height: number
  durationMs: number
  captions?: VideoCaptionTrack
  chapters?: VideoChapter[]
  embed?: boolean
}

export function HtmlVideoPlayer(props: HtmlVideoPlayerProps) {
  const mediaRef = useRef<HTMLVideoElement>(null)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)
  const animationRef = useRef<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [ready, setReady] = useState(false)
  const [timeMs, setTimeMs] = useState(0)
  const [durationMs, setDurationMs] = useState(props.durationMs)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [captionsOn, setCaptionsOn] = useState(props.captions?.defaultOn ?? true)
  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [useLive, setUseLive] = useState(Boolean(props.liveUrl))

  const postFrame = useCallback((value: number) => {
    iframeRef.current?.contentWindow?.postMessage({
      source: 'html-docs-player',
      type: 'seek',
      timeMs: value,
    }, '*')
  }, [])

  function tick() {
    const media = mediaRef.current
    if (!media || media.paused) return
    const current = media.currentTime * 1000
    setTimeMs(current)
    if (useLive) postFrame(current)
    animationRef.current = requestAnimationFrame(tick)
  }

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.data?.source !== 'html-video-runtime') return
      if (event.data.type === 'ready') {
        setReady(true)
        postFrame(mediaRef.current?.currentTime ? mediaRef.current.currentTime * 1000 : 0)
      }
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [postFrame])

  useEffect(() => () => {
    if (animationRef.current != null) cancelAnimationFrame(animationRef.current)
  }, [])

  useEffect(() => {
    iframeRef.current?.contentWindow?.postMessage({
      source: 'html-docs-player',
      type: 'captions',
      enabled: captionsOn,
    }, '*')
  }, [captionsOn])

  async function togglePlayback() {
    const media = mediaRef.current
    if (!media) return
    if (media.paused) {
      await media.play()
      setPlaying(true)
      animationRef.current = requestAnimationFrame(tick)
    } else {
      media.pause()
      setPlaying(false)
      if (animationRef.current != null) cancelAnimationFrame(animationRef.current)
      postFrame(media.currentTime * 1000)
    }
  }

  function seek(value: number) {
    const media = mediaRef.current
    if (!media) return
    media.currentTime = value / 1000
    setTimeMs(value)
    postFrame(value)
  }

  function toggleMute() {
    const media = mediaRef.current
    if (!media) return
    media.muted = !media.muted
    setMuted(media.muted)
  }

  const activeCaption = props.captions?.groups.find((group) => timeMs >= group.startMs && timeMs <= group.endMs)
  const filteredCaptions = useMemo(() => {
    const groups = props.captions?.groups ?? []
    if (!query.trim()) return groups
    return groups.filter((group) => group.text.toLowerCase().includes(query.toLowerCase()))
  }, [props.captions?.groups, query])

  return (
    <div className={props.embed ? 'w-full' : 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]'}>
      <div className="min-w-0">
        <div
          ref={shellRef}
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === ' ' || event.key.toLowerCase() === 'k') {
              event.preventDefault()
              void togglePlayback()
            } else if (event.key === 'ArrowRight') seek(Math.min(durationMs, timeMs + 5_000))
            else if (event.key === 'ArrowLeft') seek(Math.max(0, timeMs - 5_000))
            else if (event.key.toLowerCase() === 'm') toggleMute()
            else if (event.key.toLowerCase() === 'c' && props.captions) setCaptionsOn((value) => !value)
            else if (event.key.toLowerCase() === 'f') void shellRef.current?.requestFullscreen()
          }}
          className="group relative overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl shadow-black/35"
          style={{ aspectRatio: `${props.width} / ${props.height}` }}
        >
          <video
            ref={mediaRef}
            className={useLive ? 'pointer-events-none absolute h-px w-px opacity-0' : 'h-full w-full'}
            src={props.videoUrl}
            poster={props.posterUrl ?? undefined}
            playsInline
            preload="metadata"
            onLoadedMetadata={(event) => {
              const measured = event.currentTarget.duration * 1000
              if (Number.isFinite(measured)) setDurationMs(measured)
            }}
            onEnded={() => {
              setPlaying(false)
              setTimeMs(durationMs)
            }}
          />
          {useLive && props.liveUrl && (
            <>
              <iframe
                ref={iframeRef}
                title={`${props.title} live HTML composition`}
                src={props.liveUrl}
                sandbox="allow-scripts"
                className="h-full w-full border-0"
                onError={() => setUseLive(false)}
              />
              {!ready && props.posterUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={props.posterUrl} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
              )}
            </>
          )}
          {captionsOn && !useLive && activeCaption && (
            <div className="pointer-events-none absolute bottom-[3%] left-[7%] right-[7%] flex h-[14%] items-center justify-center">
              <p className="max-w-[88%] rounded-xl bg-black/80 px-5 py-2 text-center text-lg font-bold text-white sm:text-2xl">
                {activeCaption.text}
              </p>
            </div>
          )}
          <button
            type="button"
            aria-label={playing ? 'Pause video' : 'Play video'}
            onClick={togglePlayback}
            className="absolute inset-0 z-10 flex items-center justify-center bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
          >
            {!playing && (
              <span className="grid h-16 w-16 place-items-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur">
                <Play className="h-7 w-7 fill-current" />
              </span>
            )}
          </button>
          <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/60 to-transparent px-4 pb-3 pt-12 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
            <input
              aria-label="Video position"
              type="range"
              min={0}
              max={Math.max(1, durationMs)}
              step={50}
              value={Math.min(timeMs, durationMs)}
              onChange={(event) => seek(Number(event.target.value))}
              className="mb-3 h-1.5 w-full cursor-pointer accent-white"
            />
            <div className="flex items-center gap-2 text-white">
              <ControlButton label={playing ? 'Pause' : 'Play'} onClick={togglePlayback}>
                {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
              </ControlButton>
              <ControlButton label={muted ? 'Unmute' : 'Mute'} onClick={toggleMute}>
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </ControlButton>
              <input
                aria-label="Volume"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(event) => {
                  const next = Number(event.target.value)
                  setVolume(next)
                  if (mediaRef.current) {
                    mediaRef.current.volume = next
                    mediaRef.current.muted = next === 0
                  }
                  setMuted(next === 0)
                }}
                className="hidden h-1 w-16 accent-white sm:block"
              />
              <span className="text-xs tabular-nums text-white/70">{formatClock(timeMs)} / {formatClock(durationMs)}</span>
              <span className="flex-1" />
              {props.captions && (
                <ControlButton label={captionsOn ? 'Hide captions' : 'Show captions'} onClick={() => setCaptionsOn((value) => !value)}>
                  {captionsOn ? <Captions className="h-4 w-4" /> : <CaptionsOff className="h-4 w-4" />}
                </ControlButton>
              )}
              <select
                aria-label="Playback speed"
                defaultValue="1"
                onChange={(event) => {
                  if (mediaRef.current) mediaRef.current.playbackRate = Number(event.target.value)
                }}
                className="rounded-md bg-white/10 px-1 py-1 text-xs text-white"
              >
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((speed) => <option key={speed} value={speed}>{speed}×</option>)}
              </select>
              <ControlButton label="Fullscreen" onClick={() => shellRef.current?.requestFullscreen()}>
                <Expand className="h-4 w-4" />
              </ControlButton>
            </div>
          </div>
        </div>
        {!props.embed && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {useLive && <span className="rounded-full bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-300">Live HTML</span>}
            {props.captions && (
              <button onClick={() => setTranscriptOpen((value) => !value)} className="inline-flex items-center gap-1.5 rounded-full bg-white/8 px-3 py-1 text-xs text-white/75 hover:bg-white/12">
                <ListVideo className="h-3.5 w-3.5" /> Transcript
              </button>
            )}
            <a href={props.videoUrl} download className="inline-flex items-center gap-1.5 rounded-full bg-white/8 px-3 py-1 text-xs text-white/75 hover:bg-white/12">
              <Download className="h-3.5 w-3.5" /> MP4
            </a>
          </div>
        )}
      </div>

      {!props.embed && (transcriptOpen || Boolean(props.chapters?.length)) && (
        <aside className="max-h-[min(72vh,720px)] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] text-white">
          {Boolean(props.chapters?.length) && (
            <div className="border-b border-white/10 p-4">
              <h2 className="mb-3 text-sm font-semibold">Chapters</h2>
              <div className="space-y-1">
                {props.chapters?.map((chapter) => (
                  <button key={chapter.id} onClick={() => seek(chapter.startMs)} className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs text-white/70 hover:bg-white/8 hover:text-white">
                    <span>{chapter.title}</span><span className="tabular-nums">{formatClock(chapter.startMs)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {transcriptOpen && props.captions && (
            <div className="flex max-h-[480px] flex-col p-4">
              <h2 className="mb-3 text-sm font-semibold">Transcript</h2>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search transcript"
                className="mb-3 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-white/30"
              />
              <div className="space-y-1 overflow-y-auto pr-1">
                {filteredCaptions.map((group) => (
                  <button key={group.id} onClick={() => seek(group.startMs)} className={`flex w-full gap-3 rounded-lg px-2 py-2 text-left text-xs leading-relaxed ${activeCaption?.id === group.id ? 'bg-white/12 text-white' : 'text-white/60 hover:bg-white/8 hover:text-white'}`}>
                    <span className="w-10 shrink-0 tabular-nums text-white/35">{formatClock(group.startMs)}</span>
                    <span>{group.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      )}
    </div>
  )
}

function ControlButton(props: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={props.label} onClick={props.onClick} className="grid h-8 w-8 place-items-center rounded-full hover:bg-white/10">
      {props.children}
    </button>
  )
}

function formatClock(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

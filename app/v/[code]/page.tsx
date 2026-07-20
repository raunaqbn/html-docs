import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Download, Play } from 'lucide-react'
import { getSharedHtmlVideoByCode } from '@/lib/actions/html-video'

interface PageProps {
  params: Promise<{ code: string }>
}

export const revalidate = 300

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params
  const video = await getSharedHtmlVideoByCode(code)
  if (!video) return { title: 'Video — HTML Docs' }

  const description = `Watch “${video.title}”, an HTML-authored video shared with HTML Docs.`
  return {
    title: `${video.title} — HTML Docs`,
    description,
    openGraph: {
      title: video.title,
      description,
      type: 'website',
      siteName: 'HTML Docs',
      videos: [{
        url: video.videoUrl,
        secureUrl: video.videoUrl,
        type: 'video/mp4',
        width: video.width,
        height: video.height,
      }],
      images: video.posterUrl
        ? [{ url: video.posterUrl, width: video.width, height: video.height, alt: video.title }]
        : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title: video.title,
      description,
      images: video.posterUrl ? [video.posterUrl] : undefined,
    },
  }
}

export default async function SharedVideoPage({ params }: PageProps) {
  const { code } = await params
  const video = await getSharedHtmlVideoByCode(code)
  if (!video) notFound()

  const minutes = Math.max(1, Math.round(video.durationMs / 60_000))

  return (
    <main className="min-h-screen bg-[#08090d] px-4 py-8 text-white sm:px-8 sm:py-12">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        <header className="flex items-start justify-between gap-6">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-white/50">
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              HTML Docs video · {minutes} min
            </div>
            <h1 className="max-w-4xl text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
              {video.title}
            </h1>
          </div>
          <a
            href={video.videoUrl}
            download
            className="inline-flex shrink-0 items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-sm font-medium text-white transition hover:bg-white/15"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Download</span>
          </a>
        </header>

        <div
          className="overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl shadow-black/40"
          style={{ aspectRatio: `${video.width} / ${video.height}` }}
        >
          <video
            className="h-full w-full"
            src={video.videoUrl}
            poster={video.posterUrl ?? undefined}
            controls
            playsInline
            preload="metadata"
          >
            Your browser does not support HTML video.
          </video>
        </div>

        <p className="text-center text-xs text-white/35">
          Deterministically rendered from HTML with HTML Docs
        </p>
      </div>
    </main>
  )
}

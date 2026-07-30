import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Play } from 'lucide-react'
import { getSharedHtmlVideoByCode } from '@/lib/actions/html-video'
import { HtmlVideoPlayer } from '@/components/html-video-player'

interface PageProps {
  params: Promise<{ code: string }>
  searchParams: Promise<{ embed?: string }>
}

export const revalidate = 300

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params
  const video = await getSharedHtmlVideoByCode(code)
  if (!video) {
    return {
      title: 'Video — HTML Docs',
      robots: { index: false, follow: false, noarchive: true },
    }
  }

  const description = `Watch “${video.title}”, an HTML-authored video shared with HTML Docs.`
  return {
    title: `${video.title} — HTML Docs`,
    description,
    robots: { index: false, follow: false, noarchive: true },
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

export default async function SharedVideoPage({ params, searchParams }: PageProps) {
  const [{ code }, query] = await Promise.all([params, searchParams])
  const video = await getSharedHtmlVideoByCode(code)
  if (!video) notFound()
  const embed = query.embed === '1'

  const minutes = Math.max(1, Math.round(video.durationMs / 60_000))

  if (embed) {
    return (
      <main className="min-h-screen bg-black">
        <HtmlVideoPlayer
          title={video.title}
          videoUrl={video.videoUrl}
          posterUrl={video.posterUrl}
          liveUrl={video.hasLiveComposition ? `/v/${video.shareCode}/composition` : undefined}
          width={video.width}
          height={video.height}
          durationMs={video.durationMs}
          captions={video.captions}
          chapters={video.chapters}
          embed
        />
      </main>
    )
  }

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
        </header>

        <HtmlVideoPlayer
          title={video.title}
          videoUrl={video.videoUrl}
          posterUrl={video.posterUrl}
          liveUrl={video.hasLiveComposition ? `/v/${video.shareCode}/composition` : undefined}
          width={video.width}
          height={video.height}
          durationMs={video.durationMs}
          captions={video.captions}
          chapters={video.chapters}
        />

        <p className="text-center text-xs text-white/35">
          Live, seek-safe HTML composition with an immutable MP4 fallback
        </p>
      </div>
    </main>
  )
}

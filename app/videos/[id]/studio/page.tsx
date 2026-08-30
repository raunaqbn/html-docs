import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { buildPlayerDocument } from '@html-docs/html-video'
import { videoCompositionSchema } from '@html-docs/html-video/types'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { VideoGuidedStudio } from '@/components/video-guided-studio'

export const dynamic = 'force-dynamic'

export default async function VideoStudioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) redirect(`/auth/login?redirect=${encodeURIComponent(`/videos/${id}/studio`)}`)
  const admin = createAdminClient()
  const { data: video } = await admin
    .from('video_compositions')
    .select('id, owner_id, share_code, title, prompt, status, composition, generation_metadata')
    .eq('id', id)
    .maybeSingle()
  if (!video || video.owner_id !== user.id) notFound()
  const parsed = videoCompositionSchema.safeParse(video.composition)
  if (!parsed.success) {
    const { data: requests } = await admin.from('video_edit_requests').select('id, instruction, status, created_at').eq('composition_id', id).order('created_at', { ascending: false })
    return (
      <main className="min-h-screen bg-[#090b11] px-5 py-12 text-white">
        <div className="mx-auto max-w-3xl">
          <Link
            href="/documents?tab=videos"
            className="mb-8 inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-white/55 transition-colors hover:bg-white/8 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-mark"
          >
            <ArrowLeft className="size-4" />
            Back to Library
          </Link>
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-indigo-300">Guided Studio · queued</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight">{video.title}</h1>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-white/60">{video.prompt}</p>
          <div className="mt-8 rounded-2xl border border-white/10 bg-white/[.04] p-5">
            <p className="text-sm font-semibold">Continue in Codex or Claude</p>
            <p className="mt-1 text-sm text-white/50">The production brief is persistent. The local HTML Docs skill can read it, author the source-grounded project, render it, and push the first immutable version back here.</p>
            <code className="mt-4 block overflow-x-auto rounded-xl bg-black/35 px-4 py-3 text-sm text-indigo-200">html-docs-video studio requests {id}</code>
          </div>
          <section className="mt-8">
            <h2 className="text-sm font-semibold">Queued direction</h2>
            <div className="mt-3 space-y-2">
              {(requests ?? []).map((request) => (
                <div key={request.id} className="rounded-xl border border-white/8 bg-white/[.025] p-4">
                  <div className="flex items-center justify-between text-xs"><span className="rounded-full bg-amber-300/10 px-2 py-1 text-amber-200">{request.status}</span><span className="text-white/30">{new Date(request.created_at).toLocaleString()}</span></div>
                  <p className="mt-3 text-sm leading-relaxed text-white/65">{request.instruction}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    )
  }

  const [{ data: render }, { data: versions }, { data: requests }, { data: overrides }, { data: draft }] = await Promise.all([
    admin.from('video_renders').select('output_url').eq('composition_id', id).eq('status', 'complete').order('completed_at', { ascending: false }).limit(1).maybeSingle(),
    admin.from('video_project_versions').select('id, version, created_at, quality_report').eq('composition_id', id).order('version', { ascending: false }),
    admin.from('video_edit_requests').select('id, instruction, status, created_at').eq('composition_id', id).order('created_at', { ascending: false }),
    admin.from('video_manual_overrides').select('id, scene_id, element_id, properties').eq('composition_id', id),
    admin.from('video_studio_drafts').select('id, project_patch, revision, updated_at').eq('composition_id', id).eq('owner_id', user.id).maybeSingle(),
  ])

  return (
    <VideoGuidedStudio
      compositionId={id}
      shareCode={video.share_code}
      composition={parsed.data}
      playerDocument={buildPlayerDocument(parsed.data)}
      renderUrl={render?.output_url}
      versions={versions ?? []}
      requests={requests ?? []}
      overrides={overrides ?? []}
      draft={draft ?? null}
    />
  )
}

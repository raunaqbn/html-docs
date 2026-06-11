import { NextResponse } from 'next/server'
import {
  DESKTOP_ARTIFACTS,
  DESKTOP_RELEASE_TAG,
  isDesktopPlatformId,
} from '@/lib/desktop-downloads'

/**
 * Stable download URLs for the desktop app: /download/mac, /download/windows,
 * /download/linux-x64, /download/linux-arm64.
 *
 * Resolution order:
 *  1. DESKTOP_DOWNLOAD_BASE_URL — a public bucket/CDN that serves the
 *     artifact files directly; we just redirect to <base>/<filename>.
 *  2. GITHUB_TOKEN (+ optional DESKTOP_RELEASE_REPO, default raunaqbn/html-docs)
 *     — looks up the release asset on the (private) repo and redirects the
 *     visitor to GitHub's short-lived signed URL, which needs no auth. The
 *     token never reaches the client.
 *
 * Redirects are 302 + no-store so a new release under the same tag is picked
 * up immediately and signed URLs are never cached past their lifetime.
 */

export const dynamic = 'force-dynamic'

const RELEASE_REPO = process.env.DESKTOP_RELEASE_REPO ?? 'raunaqbn/html-docs'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ platform: string }> },
) {
  const { platform } = await params
  if (!isDesktopPlatformId(platform)) {
    return NextResponse.json(
      { error: `Unknown platform "${platform}"`, platforms: Object.keys(DESKTOP_ARTIFACTS) },
      { status: 404 },
    )
  }
  const filename = DESKTOP_ARTIFACTS[platform]

  const baseUrl = process.env.DESKTOP_DOWNLOAD_BASE_URL
  if (baseUrl) {
    return NextResponse.redirect(
      `${baseUrl.replace(/\/+$/, '')}/${encodeURIComponent(filename)}`,
      { status: 302, headers: NO_STORE },
    )
  }

  const token = process.env.GITHUB_TOKEN
  if (!token) {
    return NextResponse.json(
      { error: 'Desktop downloads are not configured yet.' },
      { status: 503 },
    )
  }

  const ghHeaders = {
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  }

  const releaseRes = await fetch(
    `https://api.github.com/repos/${RELEASE_REPO}/releases/tags/${DESKTOP_RELEASE_TAG}`,
    { headers: { ...ghHeaders, Accept: 'application/vnd.github+json' } },
  )
  if (!releaseRes.ok) {
    return NextResponse.json(
      { error: `Release ${DESKTOP_RELEASE_TAG} not found.` },
      { status: 502 },
    )
  }
  const release: { assets?: Array<{ name: string; url: string }> } = await releaseRes.json()
  const asset = release.assets?.find((a) => a.name === filename)
  if (!asset) {
    return NextResponse.json(
      { error: `Asset ${filename} not found on release ${DESKTOP_RELEASE_TAG}.` },
      { status: 404 },
    )
  }

  // Requesting the asset as octet-stream returns a 302 to a time-limited
  // signed URL that requires no authentication — hand that to the visitor.
  const assetRes = await fetch(asset.url, {
    headers: { ...ghHeaders, Accept: 'application/octet-stream' },
    redirect: 'manual',
  })
  const signedUrl = assetRes.headers.get('location')
  await assetRes.body?.cancel()
  if (!signedUrl) {
    return NextResponse.json(
      { error: 'Could not resolve a download URL for this asset.' },
      { status: 502 },
    )
  }
  return NextResponse.redirect(signedUrl, { status: 302, headers: NO_STORE })
}

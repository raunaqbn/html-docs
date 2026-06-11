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
 * Binaries are hosted as release assets on a public companion repo
 * (the app source repo is private, so its own release assets can't be
 * fetched anonymously). Override the location without a code change by
 * setting DESKTOP_DOWNLOAD_BASE_URL to any public bucket/CDN that serves
 * the artifact files at <base>/<filename>.
 */

export const dynamic = 'force-dynamic'

const PUBLIC_RELEASE_BASE = `https://github.com/raunaqbn/html-docs-desktop-releases/releases/download/${DESKTOP_RELEASE_TAG}`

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
  const base = process.env.DESKTOP_DOWNLOAD_BASE_URL?.replace(/\/+$/, '') ?? PUBLIC_RELEASE_BASE

  return NextResponse.redirect(`${base}/${encodeURIComponent(filename)}`, {
    status: 302,
    // no-store so a re-tagged release or base-URL change takes effect immediately
    headers: { 'Cache-Control': 'no-store' },
  })
}

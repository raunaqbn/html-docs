/**
 * Single source of truth for desktop-app download metadata.
 *
 * The landing page links to /download/<platform>; that route resolves the
 * platform id to an artifact filename here, then redirects to the actual
 * binary (GitHub release asset or a static base URL — see
 * app/download/[platform]/route.ts).
 *
 * When cutting a new desktop release: bump DESKTOP_VERSION to match
 * apps/desktop/package.json, rebuild, and upload the new artifacts under
 * the new tag. Artifact names follow the electron-builder artifactName
 * patterns in apps/desktop/electron-builder.yml.
 */

export const DESKTOP_VERSION = '0.1.0'
export const DESKTOP_RELEASE_TAG = `desktop-v${DESKTOP_VERSION}`

export type DesktopPlatformId = 'mac' | 'windows' | 'linux-x64' | 'linux-arm64'

export const DESKTOP_ARTIFACTS: Record<DesktopPlatformId, string> = {
  mac: `HTML-Docs-${DESKTOP_VERSION}-mac-arm64.dmg`,
  windows: `HTML-Docs-${DESKTOP_VERSION}-win-x64.exe`,
  'linux-x64': `HTML-Docs-${DESKTOP_VERSION}-linux-x86_64.AppImage`,
  'linux-arm64': `HTML-Docs-${DESKTOP_VERSION}-linux-arm64.AppImage`,
}

export function isDesktopPlatformId(value: string): value is DesktopPlatformId {
  return value in DESKTOP_ARTIFACTS
}

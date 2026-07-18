/**
 * Reading and identifying vault documents. A vault doc is a plain,
 * self-contained .html file. Identity is a UUID embedded as
 * `<meta name="htmldocs-id" content="...">` — it survives renames, agent
 * edits, and cloud round-trips. Files that don't carry the meta yet get a
 * provisional path-based id; the real id is injected on first save (M3)
 * so a read-only session never mutates user files.
 */

import { promises as fs } from 'node:fs'
import path from 'node:path'
import { parseHtml, extractTitle } from '@html-docs/editor/parser'
import type { LoadedDoc } from '../../shared/ipc-contract'
import {
  extractMarkdownId,
  isMarkdownPath,
  markdownTitle,
  markdownToVaultHtml,
} from './markdown-file'

const META_RE = /<meta\s+name=["']htmldocs-id["']\s+content=["']([^"']+)["']\s*\/?>/i

export function extractDocId(html: string): string | null {
  const m = html.match(META_RE)
  return m ? m[1] : extractMarkdownId(html)
}

export function provisionalId(relPath: string): string {
  return `path:${relPath}`
}

/** Inject (or replace) the identity meta tag in a full HTML document. */
export function withDocId(html: string, docId: string): string {
  const tag = `<meta name="htmldocs-id" content="${docId}">`
  if (META_RE.test(html)) {
    return html.replace(META_RE, tag)
  }
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head([^>]*)>/i, `<head$1>\n${tag}`)
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html([^>]*)>/i, `<html$1><head>${tag}</head>`)
  }
  return `${tag}\n${html}`
}

/** Heuristic for Notion-style blank docs created by html-docs (they carry
 *  the blank-doc stylesheet marker class on <body>). */
function detectIsBlank(html: string): boolean {
  return /class=["'][^"']*blank-doc[^"']*["']/i.test(html)
}

// ── Asset URL mapping ────────────────────────────────────────────────────
// Vault files stay portable: image srcs are written as paths relative to
// the document (e.g. "assets/x.png"), so the folder opens fine in any
// browser. The renderer can't load those (its page origin is localhost in
// dev / app file in prod), so on READ we rewrite them to vault:// URLs
// served by the protocol handler in main/index.ts, and on WRITE we map
// them back. vault://doc/<relpath-from-vault-root>.

const SRC_ATTR_RE = /(\s(?:src|href|poster))=("|')([^"']+)\2/gi
const HAS_SCHEME_RE = /^[a-z][a-z0-9+.-]*:|^\/\/|^#|^\//i

export function toDisplayUrls(html: string, docRelPath: string): string {
  const docDir = path.posix.dirname(docRelPath.split(path.sep).join('/'))
  return html.replace(SRC_ATTR_RE, (full, attr, quote, value) => {
    if (HAS_SCHEME_RE.test(value)) return full
    // href="page.html" style relative links keep working via the same
    // mapping — the protocol handler serves any vault file.
    const joined = path.posix.normalize(docDir === '.' ? value : `${docDir}/${value}`)
    if (joined.startsWith('..')) return full // escapes the vault — leave it
    return `${attr}=${quote}vault://doc/${joined}${quote}`
  })
}

export function toPortableUrls(html: string, docRelPath: string): string {
  const docDir = path.posix.dirname(docRelPath.split(path.sep).join('/'))
  return html.replace(SRC_ATTR_RE, (full, attr, quote, value) => {
    if (!value.startsWith('vault://doc/')) return full
    const vaultRel = value.slice('vault://doc/'.length)
    const rel = path.posix.relative(docDir === '.' ? '' : docDir, vaultRel)
    return `${attr}=${quote}${rel}${quote}`
  })
}

export async function readVaultDoc(
  vaultRoot: string,
  relPath: string,
  docId: string,
): Promise<LoadedDoc> {
  const abs = path.join(vaultRoot, relPath)
  const [raw, stat] = await Promise.all([fs.readFile(abs, 'utf8'), fs.stat(abs)])
  const markdown = isMarkdownPath(relPath)
  const source = markdown
    ? markdownToVaultHtml(raw, path.basename(relPath).replace(/\.(?:md|markdown)$/i, ''))
    : raw

  // Local vault files are the user's own documents — trust their inline
  // scripts (same posture as redetectRegions on owned web docs). Files we
  // saved have regions inlined under data-editable-region attributes, so
  // re-collect them under their stable keys.
  const { shellHtml, regions } = parseHtml(toDisplayUrls(source, relPath), {
    allowInlineScripts: true,
    recollectExistingRegions: true,
  })

  return {
    docId,
    relPath,
    title: markdown
      ? markdownTitle(raw, path.basename(relPath).replace(/\.(?:md|markdown)$/i, ''))
      : extractTitle(raw) || path.basename(relPath, '.html'),
    shellHtml,
    regions,
    mtimeMs: stat.mtimeMs,
    isBlank: markdown ? raw.replace(/<!--\s*htmldocs-id:[\s\S]*?-->/i, '').trim() === '' : detectIsBlank(raw),
  }
}

/** Atomic write: tmp file + rename so a crash never leaves a torn doc. */
export async function atomicWrite(absPath: string, content: string): Promise<void> {
  const tmp = `${absPath}.htmldocs-tmp~`
  await fs.writeFile(tmp, content, 'utf8')
  await fs.rename(tmp, absPath)
}

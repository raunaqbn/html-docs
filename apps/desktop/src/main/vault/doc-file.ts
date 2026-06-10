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

const META_RE = /<meta\s+name=["']htmldocs-id["']\s+content=["']([^"']+)["']\s*\/?>/i

export function extractDocId(html: string): string | null {
  const m = html.match(META_RE)
  return m ? m[1] : null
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

export async function readVaultDoc(
  vaultRoot: string,
  relPath: string,
  docId: string,
): Promise<LoadedDoc> {
  const abs = path.join(vaultRoot, relPath)
  const [raw, stat] = await Promise.all([fs.readFile(abs, 'utf8'), fs.stat(abs)])

  // Local vault files are the user's own documents — trust their inline
  // scripts, same posture as redetectRegions on owned web docs.
  const { shellHtml, regions } = parseHtml(raw, { allowInlineScripts: true })

  return {
    docId,
    relPath,
    title: extractTitle(raw) || path.basename(relPath, '.html'),
    shellHtml,
    regions,
    mtimeMs: stat.mtimeMs,
    isBlank: detectIsBlank(raw),
  }
}

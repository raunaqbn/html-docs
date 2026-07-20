#!/usr/bin/env node
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import {
  auditComposition,
  captureSnapshots,
  getSampleTimes,
  loadVideoInput,
  renderComposition,
  validateCompositionStatic,
  type LoadedVideoInput,
} from './index'

async function main() {
  const [command, file, ...args] = process.argv.slice(2)
  if (!command || !file) usage()
  const loaded = await loadVideoInput(file)
  const composition = loaded.composition
  if (command === 'build') {
    if (!loaded.project) throw new Error('build expects a video project directory or video.project.json.')
    const outputPath = resolve(option(args, '--output') || join(loaded.projectRoot!, 'composition.json'))
    await writeFile(outputPath, `${JSON.stringify(composition, null, 2)}\n`)
    console.log(JSON.stringify({ outputPath, durationMs: composition.durationMs, scenes: composition.scenes.length, cues: composition.narration?.cues.length ?? 0 }, null, 2))
    return
  }
  if (command === 'check') {
    const report = validateCompositionStatic(composition)
    console.log(JSON.stringify(report, null, 2))
    process.exitCode = report.ok ? 0 : 1
    return
  }
  if (command === 'snapshot') {
    const atIndex = args.indexOf('--at')
    const times = atIndex >= 0 && args[atIndex + 1]
      ? args[atIndex + 1].split(',').map(Number)
      : getSampleTimes(composition)
    const snapshots = await captureSnapshots(composition, times)
    const outputDir = resolve(option(args, '--output-dir') || 'snapshots')
    await mkdir(outputDir, { recursive: true })
    for (const snapshot of snapshots) await writeFile(join(outputDir, `snapshot-${snapshot.timeMs}.png`), snapshot.png)
    console.log(JSON.stringify({ outputDir, snapshots: snapshots.length, timesMs: times }, null, 2))
    return
  }
  if (command === 'audit') {
    const result = await auditComposition(composition, { minimumScore: Number(option(args, '--minimum-score') || 78) })
    const outputDir = resolve(option(args, '--output-dir') || (loaded.projectRoot ? join(loaded.projectRoot, 'quality') : 'video-quality'))
    await mkdir(outputDir, { recursive: true })
    await writeFile(join(outputDir, 'quality-report.json'), `${JSON.stringify(result.report, null, 2)}\n`)
    if (result.contactSheet) await writeFile(join(outputDir, 'contact-sheet.png'), result.contactSheet)
    for (const snapshot of result.snapshots) await writeFile(join(outputDir, `frame-${snapshot.timeMs}.png`), snapshot.png)
    console.log(JSON.stringify({ ...result.report, outputDir }, null, 2))
    process.exitCode = result.report.ok ? 0 : 1
    return
  }
  if (command === 'render') {
    const outputIndex = args.indexOf('--output')
    const outputPath = outputIndex >= 0 && args[outputIndex + 1] ? resolve(args[outputIndex + 1]) : resolve('render.mp4')
    const result = await renderComposition(composition, {
      outputPath,
      audioPath: option(args, '--voiceover') || loaded.voiceoverPath,
      quality: (option(args, '--quality') as 'draft' | 'standard' | 'high' | undefined) ?? 'standard',
      onProgress({ frame, totalFrames }) {
        if (frame === 1 || frame === totalFrames || frame % 120 === 0) process.stderr.write(`Rendering ${frame}/${totalFrames} frames\r`)
      },
    })
    process.stderr.write('\n')
    console.log(JSON.stringify(result, null, 2))
    return
  }
  if (command === 'publish') {
    await publishLocalVideo(loaded, args)
    return
  }
  usage()
}

async function publishLocalVideo(loaded: LoadedVideoInput, args: string[]) {
  const composition = loaded.composition
  const documentId = option(args, '--document')
  const prompt = option(args, '--prompt')
  const apiKey = option(args, '--api-key') || process.env.HTMLDOCS_API_KEY
  const baseUrl = (option(args, '--base-url') || process.env.HTMLDOCS_BASE_URL || 'https://www.html-docs.com').replace(/\/$/, '')
  if (!documentId) throw new Error('--document is required.')
  if (!prompt) throw new Error('--prompt is required.')
  if (!apiKey) throw new Error('Set HTMLDOCS_API_KEY or pass --api-key with an account key from HTML Docs settings.')

  const report = validateCompositionStatic(composition)
  if (!report.ok) throw new Error(`Composition validation failed:\n${report.findings.map((finding) => `- ${finding.message}`).join('\n')}`)
  const audit = await auditComposition(composition)
  if (!audit.report.ok && !args.includes('--skip-quality-gate')) {
    throw new Error(`Quality gate failed (${audit.report.score}/${audit.report.minimumScore}). Run audit, inspect its contact sheet, and fix the reported scenes. Use --skip-quality-gate only for an intentional draft.`)
  }

  const requestedOutput = option(args, '--output')
  const workingDir = await mkdtemp(join(tmpdir(), 'html-docs-local-video-'))
  const outputPath = requestedOutput ? resolve(requestedOutput) : join(workingDir, 'render.mp4')
  const posterPath = join(workingDir, 'poster.png')
  try {
    const determinismTime = Math.floor(composition.durationMs * 0.6)
    const determinism = await captureSnapshots(composition, [determinismTime, determinismTime])
    if (!determinism[0]?.png.equals(determinism[1]?.png)) {
      throw new Error('Browser validation failed: repeated seeks to the same timestamp produced different pixels.')
    }
    const result = await renderComposition(composition, {
      outputPath,
      audioPath: option(args, '--voiceover') || loaded.voiceoverPath,
      quality: (option(args, '--quality') as 'draft' | 'standard' | 'high' | undefined) ?? 'standard',
      onProgress({ frame, totalFrames }) {
        if (frame === 1 || frame === totalFrames || frame % 30 === 0) {
          process.stderr.write(`Rendering ${frame}/${totalFrames} frames\r`)
        }
      },
    })
    process.stderr.write('\n')
    await writeFile(posterPath, determinism[0].png)

    const prepare = await apiJson(`${baseUrl}/api/v1/docs/${documentId}/videos`, apiKey, {
      prompt,
      title: option(args, '--title') || composition.title,
      after_region_key: option(args, '--after') || undefined,
      replace_region_key: option(args, '--replace-region') || undefined,
      quality: option(args, '--quality') || 'standard',
      provider: option(args, '--provider') || 'other-local-agent',
      model: option(args, '--model') || undefined,
      composition,
    }) as PrepareResponse

    const storage = createClient(prepare.upload.supabase_url, prepare.upload.supabase_anon_key, {
      auth: { autoRefreshToken: false, persistSession: false },
    }).storage.from(prepare.upload.bucket)
    const [videoBytes, posterBytes] = await Promise.all([readFile(outputPath), readFile(posterPath)])
    const [videoUpload, posterUpload] = await Promise.all([
      storage.uploadToSignedUrl(prepare.upload.video.path, prepare.upload.video.token, videoBytes, { contentType: 'video/mp4' }),
      storage.uploadToSignedUrl(prepare.upload.poster.path, prepare.upload.poster.token, posterBytes, { contentType: 'image/png' }),
    ])
    if (videoUpload.error) throw new Error(`Video upload failed: ${videoUpload.error.message}`)
    if (posterUpload.error) throw new Error(`Poster upload failed: ${posterUpload.error.message}`)

    const file = await stat(outputPath)
    const complete = await apiJson(
      `${baseUrl}/api/v1/docs/${documentId}/videos/${prepare.composition_id}/complete`,
      apiKey,
      { render_id: prepare.render_id, frame_count: result.frameCount, file_size_bytes: file.size },
    )
    console.log(JSON.stringify({ ...complete, outputPath, compositionId: prepare.composition_id }, null, 2))
  } finally {
    await rm(workingDir, { recursive: true, force: true })
  }
}

type PrepareResponse = {
  composition_id: string
  render_id: string
  upload: {
    bucket: string
    supabase_url: string
    supabase_anon_key: string
    video: { path: string; token: string }
    poster: { path: string; token: string }
  }
}

function option(args: string[], name: string) {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

async function apiJson(url: string, apiKey: string, body: unknown) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const value = await response.json() as Record<string, unknown>
  if (!response.ok) throw new Error(typeof value.error === 'string' ? value.error : `HTML Docs API failed (${response.status}).`)
  return value
}

function usage(): never {
  console.error('Usage: html-docs-video <build|check|snapshot|audit|render|publish> <project-dir|composition.json> [options]')
  process.exit(2)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : error)
  process.exit(1)
})

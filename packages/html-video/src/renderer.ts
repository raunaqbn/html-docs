import { mkdir, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import { spawn } from 'node:child_process'
import ffmpegStatic from 'ffmpeg-static'
import { launchVideoBrowser, prepareCompositionPage, seekPage } from './browser'
import { validateCompositionStatic } from './validate'
import type { RenderOptions, RenderResult, VideoComposition } from './types'

export async function renderComposition(
  composition: VideoComposition,
  options: RenderOptions,
): Promise<RenderResult> {
  const validation = validateCompositionStatic(composition)
  if (!validation.ok) {
    throw new Error(`Composition validation failed:\n${validation.findings.filter((f) => f.severity === 'error').map((f) => `- ${f.code}: ${f.message}`).join('\n')}`)
  }

  const format = options.format ?? inferFormat(options.outputPath)
  const totalFrames = Math.ceil((composition.durationMs / 1000) * composition.fps)
  await mkdir(dirname(options.outputPath), { recursive: true })
  const encoder = startEncoder(composition, { ...options, format })
  const browser = await launchVideoBrowser(options.executablePath)

  try {
    const page = await prepareCompositionPage(browser, composition, options.variables)
    for (let frame = 0; frame < totalFrames; frame += 1) {
      const timeMs = Math.min(composition.durationMs, (frame / composition.fps) * 1000)
      await seekPage(page, timeMs)
      const png = Buffer.from(await page.screenshot({ type: 'png', omitBackground: format === 'webm' }))
      if (!encoder.stdin.write(png)) await new Promise<void>((resolve) => encoder.stdin.once('drain', resolve))
      options.onProgress?.({ frame: frame + 1, totalFrames })
    }
    encoder.stdin.end()
    await page.close()
    await encoder.done
  } catch (error) {
    encoder.kill()
    throw error
  } finally {
    await browser.close()
  }

  const file = await stat(options.outputPath)
  return {
    outputPath: options.outputPath,
    format,
    frameCount: totalFrames,
    durationMs: composition.durationMs,
    bytes: file.size,
  }
}

function inferFormat(outputPath: string): 'mp4' | 'webm' | 'gif' {
  if (outputPath.toLowerCase().endsWith('.webm')) return 'webm'
  if (outputPath.toLowerCase().endsWith('.gif')) return 'gif'
  return 'mp4'
}

function startEncoder(
  composition: VideoComposition,
  options: RenderOptions & { format: 'mp4' | 'webm' | 'gif' },
) {
  const ffmpegPath = options.ffmpegPath ?? process.env.HTML_VIDEO_FFMPEG_PATH ?? ffmpegStatic ?? 'ffmpeg'
  const input = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-vcodec', 'png', '-framerate', String(composition.fps), '-i', '-']
  if (options.audioPath) input.push('-i', options.audioPath)
  const quality = options.quality ?? 'standard'
  let output: string[]
  if (options.format === 'webm') {
    const crf = quality === 'draft' ? '42' : quality === 'high' ? '24' : '32'
    output = ['-c:v', 'libvpx-vp9', '-crf', crf, '-b:v', '0', '-pix_fmt', 'yuva420p', options.outputPath]
  } else if (options.format === 'gif') {
    output = ['-vf', `fps=${Math.min(30, composition.fps)}`, options.outputPath]
  } else {
    const crf = quality === 'draft' ? '30' : quality === 'high' ? '18' : '23'
    output = [
      '-c:v', 'libx264', '-preset', quality === 'high' ? 'slow' : 'medium',
      '-crf', crf, '-pix_fmt', 'yuv420p',
      ...(options.audioPath ? ['-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '160k'] : []),
      '-t', String(composition.durationMs / 1000),
      '-movflags', '+faststart', options.outputPath,
    ]
  }
  const child = spawn(ffmpegPath, [...input, ...output], { stdio: ['pipe', 'ignore', 'pipe'] })
  let stderr = ''
  child.stderr.on('data', (chunk) => { stderr += String(chunk) })
  const done = new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error(`FFmpeg exited with ${code}: ${stderr.trim()}`)))
  })
  return { stdin: child.stdin, done, kill: () => child.kill('SIGKILL') }
}

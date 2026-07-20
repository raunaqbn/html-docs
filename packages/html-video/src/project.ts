import { spawn } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import { z } from 'zod'
import { videoCompositionSchema, type VideoComposition, type VideoNarrationCue } from './types'

const cueTargetSchema = z.string().regex(/^#[a-zA-Z][a-zA-Z0-9_-]*$/, 'Cue targets must be unique ID selectors such as #scan-result.')

const projectCueSchema = z.object({
  id: z.string().min(1).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/),
  text: z.string().min(1),
  targets: z.array(cueTargetSchema).min(1).max(20),
  effect: z.enum(['fade', 'rise', 'scale', 'wipe', 'draw', 'none']).default('rise'),
  startMs: z.number().int().min(0).optional(),
  endMs: z.number().int().positive().optional(),
})

const projectSceneSchema = z.object({
  id: z.string().min(1).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/),
  label: z.string().min(1),
  layout: z.enum(['centered', 'asymmetric', 'split', 'diagram', 'timeline', 'triptych', 'layered', 'full-width']),
  html: z.string().min(1),
  css: z.string().optional(),
  script: z.string().optional(),
  durationMs: z.number().int().min(250).optional(),
  narration: z.string().min(1).optional(),
  cues: z.array(projectCueSchema).default([]),
  transition: z.enum(['cut', 'crossfade', 'push-left', 'push-up', 'zoom']).default('cut'),
})

const projectAssetSchema = z.object({
  id: z.string().min(1).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/),
  kind: z.enum(['image', 'video', 'audio', 'font']),
  src: z.string().min(1),
  mimeType: z.string().min(1).optional(),
})

export const videoProjectSchema = z.object({
  kind: z.literal('html-video-project'),
  version: z.literal(1),
  id: z.string().min(1).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/),
  title: z.string().min(1).max(200),
  width: z.number().int().min(240).max(4096).default(1280),
  height: z.number().int().min(240).max(4096).default(720),
  fps: z.union([z.literal(24), z.literal(30), z.literal(60)]).default(30),
  globalCss: z.string().optional(),
  variables: z.array(z.object({
    id: z.string().min(1).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/),
    label: z.string().min(1),
    type: z.enum(['string', 'number', 'boolean', 'color']),
    default: z.union([z.string(), z.number(), z.boolean()]),
  })).default([]),
  assets: z.array(projectAssetSchema).default([]),
  voiceover: z.object({
    audio: z.string().min(1),
    timings: z.string().min(1).optional(),
  }).optional(),
  scenes: z.array(projectSceneSchema).min(1).max(100),
})

export type VideoProject = z.infer<typeof videoProjectSchema>

export interface LoadedVideoInput {
  composition: VideoComposition
  inputPath: string
  projectRoot?: string
  voiceoverPath?: string
  project?: VideoProject
}

interface WordTiming {
  text: string
  startMs: number
  endMs: number
}

export async function loadVideoInput(input: string): Promise<LoadedVideoInput> {
  const inputPath = resolve(input)
  const inputStat = await stat(inputPath)
  const jsonPath = inputStat.isDirectory() ? join(inputPath, 'video.project.json') : inputPath
  const value = JSON.parse(await readFile(jsonPath, 'utf8')) as unknown
  if (isProjectValue(value)) return compileVideoProject(jsonPath, value)
  return { composition: videoCompositionSchema.parse(value), inputPath: jsonPath }
}

export async function compileVideoProject(projectFile: string, input?: unknown): Promise<LoadedVideoInput> {
  const inputPath = resolve(projectFile)
  const projectRoot = dirname(inputPath)
  const value = input ?? JSON.parse(await readFile(inputPath, 'utf8'))
  const project = videoProjectSchema.parse(value)
  validateProjectIds(project)

  const [globalCss, assets, sourceScenes] = await Promise.all([
    project.globalCss ? readProjectText(projectRoot, project.globalCss) : Promise.resolve(''),
    Promise.all(project.assets.map(async (asset) => {
      const assetPath = resolveProjectPath(projectRoot, asset.src)
      const bytes = await readFile(assetPath)
      const mimeType = asset.mimeType ?? inferMimeType(assetPath, asset.kind)
      return { id: asset.id, kind: asset.kind, mimeType, src: `data:${mimeType};base64,${bytes.toString('base64')}` }
    })),
    Promise.all(project.scenes.map(async (scene) => ({
      ...scene,
      htmlSource: await readProjectText(projectRoot, scene.html),
      cssSource: scene.css ? await readProjectText(projectRoot, scene.css) : '',
      scriptSource: scene.script ? await readProjectText(projectRoot, scene.script) : '',
    }))),
  ])

  for (const scene of sourceScenes) validateCueTargets(scene.id, scene.htmlSource, scene.cues)

  let audioDurationMs: number | undefined
  let voiceoverPath: string | undefined
  let wordTimings: WordTiming[] | undefined
  if (project.voiceover) {
    voiceoverPath = isAbsolute(project.voiceover.audio) ? resolve(project.voiceover.audio) : resolveProjectPath(projectRoot, project.voiceover.audio)
    audioDurationMs = await probeAudioDurationMs(voiceoverPath)
    if (project.voiceover.timings) {
      const timingPath = resolveProjectPath(projectRoot, project.voiceover.timings)
      wordTimings = parseWordTimings(JSON.parse(await readFile(timingPath, 'utf8')))
    }
  }

  const timing = buildTiming(project, sourceScenes, audioDurationMs, wordTimings)
  const composition = videoCompositionSchema.parse({
    version: 1,
    id: project.id,
    title: project.title,
    width: project.width,
    height: project.height,
    fps: project.fps,
    durationMs: timing.durationMs,
    html: sourceScenes.map((scene) => [
      `<!-- html-video-scene:start ${scene.id} -->`,
      `<section id="hv-scene-${scene.id}" class="hv-scene hv-transition-${scene.transition}" data-html-video-scene="${scene.id}" data-layout="${scene.layout}" aria-hidden="true">`,
      scene.htmlSource,
      '</section>',
      `<!-- html-video-scene:end ${scene.id} -->`,
    ].join('\n')).join('\n'),
    css: [
      '.hv-scene{position:absolute;inset:0;overflow:hidden;display:none;transform-origin:50% 50%}',
      '.hv-scene[aria-hidden="false"]{display:block}',
      globalCss,
      ...sourceScenes.map((scene) => `/* html-video-scene-css:start ${scene.id} */\n${scene.cssSource}\n/* html-video-scene-css:end ${scene.id} */`),
    ].join('\n'),
    script: buildProjectScript(sourceScenes, timing.scenes, timing.cues),
    variables: project.variables,
    assets,
    scenes: timing.scenes,
    narration: timing.narration,
  })

  return { composition, inputPath, projectRoot, voiceoverPath, project }
}

function buildTiming(
  project: VideoProject,
  scenes: Array<VideoProject['scenes'][number]>,
  audioDurationMs?: number,
  wordTimings?: WordTiming[],
) {
  if (!project.voiceover) {
    let cursor = 0
    const timedScenes = scenes.map((scene) => {
      if (!scene.durationMs) throw new Error(`Scene ${scene.id} needs durationMs because this project has no voiceover timing authority.`)
      const value = { id: scene.id, label: scene.label, layout: scene.layout, startMs: cursor, durationMs: scene.durationMs, track: 0 }
      cursor += scene.durationMs
      return value
    })
    return { durationMs: cursor, scenes: timedScenes, cues: [] as VideoNarrationCue[], narration: undefined }
  }

  if (!audioDurationMs) throw new Error('Narrated projects require a readable voiceover audio file.')
  for (const scene of scenes) {
    if (!scene.narration || scene.cues.length === 0) {
      throw new Error(`Narrated scene ${scene.id} needs narration plus one or more word-timed cues.`)
    }
    const narrationWords = tokenize(scene.narration)
    const cueWords = scene.cues.flatMap((cue) => tokenize(cue.text))
    if (narrationWords.join(' ') !== cueWords.join(' ')) {
      throw new Error(`Scene ${scene.id} cue text must cover its narration exactly, in order. Split the narration into cues; do not paraphrase it.`)
    }
  }

  let timingCursor = 0
  const cues: VideoNarrationCue[] = []
  for (const scene of scenes) {
    for (const cue of scene.cues) {
      let startMs = cue.startMs
      let endMs = cue.endMs
      if (wordTimings) {
        const cueWords = tokenize(cue.text)
        const slice = wordTimings.slice(timingCursor, timingCursor + cueWords.length)
        const actual = slice.map((word) => normalizeToken(word.text))
        if (actual.join(' ') !== cueWords.join(' ')) {
          throw new Error(`Voice timing mismatch at cue ${cue.id}. Expected “${cueWords.join(' ')}”; timing file has “${actual.join(' ')}”.`)
        }
        startMs = slice[0]?.startMs
        endMs = slice.at(-1)?.endMs
        timingCursor += cueWords.length
      }
      if (startMs == null || endMs == null) {
        throw new Error(`Cue ${cue.id} needs startMs/endMs, or the project voiceover needs an exact word-timings file.`)
      }
      if (endMs <= startMs) throw new Error(`Cue ${cue.id} must end after it starts.`)
      cues.push({ id: cue.id, sceneId: scene.id, text: cue.text, startMs, endMs, targets: cue.targets, effect: cue.effect })
    }
  }
  if (wordTimings && timingCursor !== wordTimings.length) {
    throw new Error(`Narration cues cover ${timingCursor} timed words, but the timing file contains ${wordTimings.length}. Every spoken word must belong to exactly one visual cue.`)
  }
  if (cues.at(-1)!.endMs > audioDurationMs + 50) {
    throw new Error(`The final narration cue ends at ${cues.at(-1)!.endMs}ms, after the ${audioDurationMs}ms voiceover.`)
  }

  const sceneCueGroups = scenes.map((scene) => cues.filter((cue) => cue.sceneId === scene.id))
  const boundaries = [0]
  for (let index = 0; index < sceneCueGroups.length - 1; index += 1) {
    const currentEnd = sceneCueGroups[index].at(-1)!.endMs
    const nextStart = sceneCueGroups[index + 1][0].startMs
    boundaries.push(Math.round((currentEnd + nextStart) / 2))
  }
  boundaries.push(audioDurationMs)
  const timedScenes = scenes.map((scene, index) => ({
    id: scene.id,
    label: scene.label,
    layout: scene.layout,
    startMs: boundaries[index],
    durationMs: boundaries[index + 1] - boundaries[index],
    track: 0,
  }))
  const transcript = scenes.map((scene) => scene.narration).join(' ')
  return {
    durationMs: audioDurationMs,
    scenes: timedScenes,
    cues,
    narration: { transcript, audioDurationMs, cues },
  }
}

function buildProjectScript(
  scenes: Array<VideoProject['scenes'][number] & { scriptSource: string }>,
  timedScenes: VideoComposition['scenes'],
  cues: VideoNarrationCue[],
) {
  const sceneData = scenes.map((scene, index) => ({
    id: scene.id,
    transition: scene.transition,
    startMs: timedScenes[index].startMs,
    durationMs: timedScenes[index].durationMs,
    cues: cues.filter((cue) => cue.sceneId === scene.id),
  }))
  const renderers = scenes.map((scene) => [
    `/* html-video-scene-script:start ${scene.id} */`,
    `${JSON.stringify(scene.id)}:function(ctx){`,
    'var root=ctx.root,timeMs=ctx.timeMs,progress=ctx.progress,cue=ctx.cue,phase=ctx.phase,h=ctx.helpers,variables=ctx.variables;',
    scene.scriptSource,
    '}',
    `/* html-video-scene-script:end ${scene.id} */`,
  ].join('\n')).join(',\n')
  return String.raw`(function(){
var sceneData=${JSON.stringify(sceneData)};
var renderers={${renderers}};
function transitionProgress(localMs,durationMs){
  var enter=window.HtmlVideoRuntime.phase(localMs,0,Math.min(320,durationMs*0.12));
  var leave=1-window.HtmlVideoRuntime.phase(localMs,Math.max(0,durationMs-220),durationMs);
  return Math.min(enter,leave);
}
function applyTransition(el,type,p){
  var h=window.HtmlVideoRuntime;if(type==='cut'){el.style.opacity='1';el.style.transform='none';return;}var e=h.ease.outCubic(p);el.style.opacity=String(p);
  if(type==='push-left')el.style.transform='translate3d('+h.lerp(72,0,e)+'px,0,0)';
  else if(type==='push-up')el.style.transform='translate3d(0,'+h.lerp(58,0,e)+'px,0)';
  else if(type==='zoom')el.style.transform='scale('+h.lerp(.94,1,e)+')';
  else el.style.transform='none';
}
function applyCue(root,cue,p){
  var h=window.HtmlVideoRuntime,e=h.ease.outCubic(p);
  cue.targets.forEach(function(selector){
    var target=root.querySelector(selector);if(!target)return;
    target.style.setProperty('--cue-progress',String(p));target.setAttribute('data-cue-state',p<=0?'waiting':p>=1?'landed':'active');
    if(cue.effect==='none')return;
    if(cue.effect==='fade'){target.style.opacity=String(e);return;}
    if(cue.effect==='rise'){target.style.opacity=String(e);target.style.transform='translate3d(0,'+h.lerp(34,0,e)+'px,0)';return;}
    if(cue.effect==='scale'){target.style.opacity=String(e);target.style.transform='scale('+h.lerp(.86,1,e)+')';return;}
    if(cue.effect==='wipe'){target.style.opacity=String(e);target.style.clipPath='inset(0 '+(100-e*100)+'% 0 0)';return;}
    if(cue.effect==='draw')h.drawPath(target,e);
  });
}
window.__HTML_VIDEO__={renderFrame:function(ctx){
  sceneData.forEach(function(scene,index){
    var el=ctx.root.querySelector('#hv-scene-'+scene.id),last=index===sceneData.length-1;
    var active=ctx.timeMs>=scene.startMs&&(last?ctx.timeMs<=scene.startMs+scene.durationMs:ctx.timeMs<scene.startMs+scene.durationMs);
    el.setAttribute('aria-hidden',active?'false':'true');if(!active)return;
    var local=ctx.timeMs-scene.startMs,p=window.HtmlVideoRuntime.sceneProgress(ctx.timeMs,scene.startMs,scene.durationMs);
    applyTransition(el,scene.transition,transitionProgress(local,scene.durationMs));
    var cueValues={};scene.cues.forEach(function(item){var cp=window.HtmlVideoRuntime.phase(ctx.timeMs,item.startMs,item.endMs);cueValues[item.id]=cp;applyCue(el,item,cp);});
    renderers[scene.id]({root:el,timeMs:local,globalTimeMs:ctx.timeMs,progress:p,cue:function(id){return cueValues[id]||0;},phase:window.HtmlVideoRuntime.phase,helpers:window.HtmlVideoRuntime,variables:ctx.variables});
  });
}};
})();`
}

function validateProjectIds(project: VideoProject) {
  for (const [kind, ids] of [
    ['scene', project.scenes.map((scene) => scene.id)],
    ['asset', project.assets.map((asset) => asset.id)],
    ['cue', project.scenes.flatMap((scene) => scene.cues.map((cue) => cue.id))],
  ] as const) {
    const duplicate = ids.find((id, index) => ids.indexOf(id) !== index)
    if (duplicate) throw new Error(`Duplicate ${kind} id: ${duplicate}.`)
  }
}

function validateCueTargets(sceneId: string, html: string, cues: VideoProject['scenes'][number]['cues']) {
  const ids = new Set([...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map((match) => match[1]))
  for (const cue of cues) {
    for (const target of cue.targets) {
      if (!ids.has(target.slice(1))) throw new Error(`Cue ${cue.id} targets ${target}, but that ID is not present in scene ${sceneId}.`)
    }
  }
}

function parseWordTimings(value: unknown): WordTiming[] {
  const raw = Array.isArray(value) ? value : value && typeof value === 'object' && Array.isArray((value as { words?: unknown }).words)
    ? (value as { words: unknown[] }).words
    : undefined
  if (!raw) throw new Error('Word timings must be an array, or an object with a words array.')
  const output: WordTiming[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') throw new Error('Every word timing must be an object.')
    const item = entry as Record<string, unknown>
    const text = String(item.text ?? item.word ?? '')
    const startMs = numberTime(item.startMs, item.start)
    const endMs = numberTime(item.endMs, item.end)
    const tokens = tokenize(text)
    if (!tokens.length || startMs == null || endMs == null || endMs <= startMs) throw new Error(`Invalid word timing: ${JSON.stringify(entry)}`)
    for (const token of tokens) output.push({ text: token, startMs, endMs })
  }
  for (let index = 1; index < output.length; index += 1) {
    if (output[index].startMs < output[index - 1].startMs) throw new Error('Word timings must be chronological.')
  }
  return output
}

function numberTime(milliseconds: unknown, seconds: unknown) {
  if (typeof milliseconds === 'number' && Number.isFinite(milliseconds)) return Math.round(milliseconds)
  if (typeof seconds === 'number' && Number.isFinite(seconds)) return Math.round(seconds * 1000)
  return undefined
}

function tokenize(text: string): string[] {
  return (text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? []).map(normalizeToken)
}

function normalizeToken(value: string) {
  return value.toLocaleLowerCase('en-US').replace(/’/g, "'")
}

async function readProjectText(root: string, path: string) {
  return readFile(resolveProjectPath(root, path), 'utf8')
}

function resolveProjectPath(root: string, path: string) {
  if (isAbsolute(path)) throw new Error(`Project paths must be relative: ${path}`)
  const resolved = resolve(root, path)
  const rel = relative(root, resolved)
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error(`Project path escapes its root: ${path}`)
  return resolved
}

function inferMimeType(path: string, kind: VideoProject['assets'][number]['kind']) {
  const extension = extname(path).toLowerCase()
  const known: Record<string, string> = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
  }
  return known[extension] ?? `${kind}/octet-stream`
}

async function probeAudioDurationMs(path: string) {
  const ffmpegPath = process.env.HTML_VIDEO_FFMPEG_PATH ?? ffmpegStatic ?? 'ffmpeg'
  const result = await new Promise<{ code: number | null, stderr: string }>((resolvePromise, reject) => {
    const child = spawn(ffmpegPath, ['-hide_banner', '-i', path, '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (chunk) => { stderr += String(chunk) })
    child.once('error', reject)
    child.once('close', (code) => resolvePromise({ code, stderr }))
  })
  const match = result.stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!match) throw new Error(`Could not read voiceover duration from ${path}.`)
  return Math.round((Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) * 1000)
}

function isProjectValue(value: unknown): value is VideoProject {
  return Boolean(value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'html-video-project')
}

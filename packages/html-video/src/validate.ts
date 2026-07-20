import { videoCompositionSchema, type ValidationFinding, type ValidationReport, type VideoComposition } from './types'

const FORBIDDEN_SCRIPT_PATTERNS: Array<[RegExp, string, string]> = [
  [/\bDate\s*\.\s*now\s*\(/, 'wall_clock', 'Date.now() makes frames depend on the wall clock.'],
  [/\bperformance\s*\.\s*now\s*\(/, 'wall_clock', 'performance.now() makes frames depend on the wall clock.'],
  [/\bMath\s*\.\s*random\s*\(/, 'unseeded_random', 'Use HtmlVideoRuntime.seededRandom() instead of Math.random().'],
  [/\brequestAnimationFrame\s*\(/, 'self_playing_animation', 'Rendering is seek-driven; requestAnimationFrame() is not allowed.'],
  [/\bset(?:Timeout|Interval)\s*\(/, 'timer', 'Timers are not deterministic during frame capture.'],
  [/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource)\b/, 'network', 'Runtime network access is not allowed.'],
  [/\b(?:localStorage|sessionStorage|indexedDB)\b/, 'storage', 'Composition storage access is not allowed.'],
  [/\b(?:window\s*\.\s*)?(?:parent|top|opener)\b/, 'parent_access', 'Composition code cannot access a parent or opener window.'],
  [/\b(?:eval|Function)\s*\(/, 'dynamic_code', 'Dynamic code evaluation is not allowed.'],
  [/\b(?:Worker|SharedWorker)\s*\(/, 'worker', 'Worker processes are not allowed in compositions.'],
  [/\bimport\s*\(/, 'dynamic_import', 'Dynamic imports are not allowed.'],
]

const REMOTE_URL = /(?:https?:)?\/\//i

export function validateCompositionStatic(input: unknown): ValidationReport {
  const findings: ValidationFinding[] = []
  const parsed = videoCompositionSchema.safeParse(input)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      findings.push({
        code: 'schema',
        severity: 'error',
        path: issue.path.join('.'),
        message: issue.message,
      })
    }
    return { ok: false, findings, sampledTimesMs: [] }
  }

  const composition = parsed.data
  validateIds(composition, findings)
  validateScenes(composition, findings)
  validateSources(composition, findings)
  validateScript(composition, findings)

  if (!/window\s*\.\s*__HTML_VIDEO__\s*=/.test(composition.script)) {
    findings.push({
      code: 'missing_runtime_registration',
      severity: 'error',
      message: 'Script must assign window.__HTML_VIDEO__ with a renderFrame(context) function.',
      path: 'script',
    })
  }
  if (!/\brenderFrame\s*[:(]/.test(composition.script)) {
    findings.push({
      code: 'missing_render_frame',
      severity: 'error',
      message: 'Composition does not define renderFrame(context).',
      path: 'script',
    })
  }

  return {
    ok: findings.every((finding) => finding.severity !== 'error'),
    findings,
    sampledTimesMs: getSampleTimes(composition),
  }
}

export function getSampleTimes(composition: VideoComposition): number[] {
  const values = new Set<number>([0, Math.max(0, composition.durationMs - Math.round(1000 / composition.fps))])
  for (const scene of composition.scenes) {
    values.add(scene.startMs)
    values.add(Math.min(composition.durationMs, scene.startMs + Math.floor(scene.durationMs / 2)))
    values.add(Math.min(composition.durationMs, scene.startMs + scene.durationMs))
  }
  return [...values].filter((value) => value >= 0 && value <= composition.durationMs).sort((a, b) => a - b)
}

function validateIds(composition: VideoComposition, findings: ValidationFinding[]) {
  for (const [label, ids] of [
    ['scene', composition.scenes.map((scene) => scene.id)],
    ['asset', composition.assets.map((asset) => asset.id)],
    ['variable', composition.variables.map((variable) => variable.id)],
  ] as const) {
    const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index)
    for (const id of new Set(duplicates)) {
      findings.push({ code: 'duplicate_id', severity: 'error', message: `Duplicate ${label} id: ${id}.`, path: `${label}s` })
    }
  }
}

function validateScenes(composition: VideoComposition, findings: ValidationFinding[]) {
  for (const scene of composition.scenes) {
    if (scene.startMs + scene.durationMs > composition.durationMs) {
      findings.push({
        code: 'scene_out_of_bounds',
        severity: 'error',
        message: `Scene ${scene.id} ends after the composition duration.`,
        path: `scenes.${scene.id}`,
      })
    }
  }
  const tracks = new Map<number, typeof composition.scenes>()
  for (const scene of composition.scenes) tracks.set(scene.track, [...(tracks.get(scene.track) ?? []), scene])
  for (const [track, scenes] of tracks) {
    const sorted = [...scenes].sort((a, b) => a.startMs - b.startMs)
    for (let index = 1; index < sorted.length; index += 1) {
      const previous = sorted[index - 1]
      const current = sorted[index]
      if (current.startMs < previous.startMs + previous.durationMs) {
        findings.push({
          code: 'scene_overlap',
          severity: 'error',
          message: `Scenes ${previous.id} and ${current.id} overlap on track ${track}.`,
          path: 'scenes',
        })
      }
    }
  }
}

function validateSources(composition: VideoComposition, findings: ValidationFinding[]) {
  if (REMOTE_URL.test(composition.html) || REMOTE_URL.test(composition.css)) {
    findings.push({ code: 'remote_url', severity: 'error', message: 'Remote URLs are not allowed in composition HTML or CSS.' })
  }
  if (/<(?:script|style|iframe|object|embed|form|base|link|audio|video)\b/i.test(composition.html)) {
    findings.push({
      code: 'forbidden_html_element',
      severity: 'error',
      message: 'Composition HTML contains an element that is unsafe or not seek-controlled by the runtime.',
      path: 'html',
    })
  }
  if (/\son[a-z]+\s*=/i.test(composition.html) || /javascript\s*:/i.test(composition.html)) {
    findings.push({
      code: 'inline_html_script',
      severity: 'error',
      message: 'Composition HTML cannot contain event-handler attributes or javascript: URLs.',
      path: 'html',
    })
  }
  if (/<\s*\/\s*style\b/i.test(composition.css)) {
    findings.push({ code: 'style_breakout', severity: 'error', message: 'Composition CSS cannot close the runtime style element.', path: 'css' })
  }
  if (/@keyframes\b/i.test(composition.css) || /\b(?:animation|transition)(?:-[a-z-]+)?\s*:/i.test(composition.css)) {
    findings.push({
      code: 'self_playing_css',
      severity: 'error',
      message: 'Render-critical motion must be derived from timeMs, not CSS animations or transitions.',
      path: 'css',
    })
  }
  if (/<\s*\/\s*script\b/i.test(composition.script)) {
    findings.push({ code: 'script_breakout', severity: 'error', message: 'Composition script cannot close the runtime script element.', path: 'script' })
  }
  for (const asset of composition.assets) {
    if (!/^(?:data:|blob:|asset:)/i.test(asset.src)) {
      findings.push({
        code: 'undeclared_asset_protocol',
        severity: 'error',
        message: `Asset ${asset.id} must use data:, blob:, or asset: storage references.`,
        path: `assets.${asset.id}.src`,
      })
    }
  }
}

function validateScript(composition: VideoComposition, findings: ValidationFinding[]) {
  for (const [pattern, code, message] of FORBIDDEN_SCRIPT_PATTERNS) {
    if (pattern.test(composition.script)) findings.push({ code, severity: 'error', message, path: 'script' })
  }
}

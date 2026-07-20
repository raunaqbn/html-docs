import { z } from 'zod'

export const videoVariableSchema = z.object({
  id: z.string().min(1).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/),
  label: z.string().min(1),
  type: z.enum(['string', 'number', 'boolean', 'color']),
  default: z.union([z.string(), z.number(), z.boolean()]),
})

export const videoAssetSchema = z.object({
  id: z.string().min(1).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/),
  kind: z.enum(['image', 'video', 'audio', 'font']),
  src: z.string().min(1),
  mimeType: z.string().min(1),
})

export const videoSceneSchema = z.object({
  id: z.string().min(1).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/),
  label: z.string().optional(),
  layout: z.enum(['centered', 'asymmetric', 'split', 'diagram', 'timeline', 'triptych', 'layered', 'full-width']).optional(),
  startMs: z.number().int().min(0),
  durationMs: z.number().int().positive(),
  track: z.number().int().min(0).max(99),
})

export const videoNarrationCueSchema = z.object({
  id: z.string().min(1).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/),
  sceneId: z.string().min(1),
  text: z.string().min(1),
  startMs: z.number().int().min(0),
  endMs: z.number().int().positive(),
  targets: z.array(z.string().min(1)).min(1).max(20),
  effect: z.enum(['fade', 'rise', 'scale', 'wipe', 'draw', 'none']).default('rise'),
})

export const videoNarrationSchema = z.object({
  transcript: z.string().min(1),
  audioDurationMs: z.number().int().positive().optional(),
  cues: z.array(videoNarrationCueSchema).min(1).max(500),
})

export const videoCompositionSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/),
  title: z.string().min(1).max(200),
  width: z.number().int().min(240).max(4096),
  height: z.number().int().min(240).max(4096),
  fps: z.union([z.literal(24), z.literal(30), z.literal(60)]),
  durationMs: z.number().int().min(250).max(180_000),
  html: z.string().min(1).max(500_000),
  css: z.string().max(500_000),
  script: z.string().min(1).max(500_000),
  variables: z.array(videoVariableSchema).max(50).default([]),
  assets: z.array(videoAssetSchema).max(100).default([]),
  scenes: z.array(videoSceneSchema).min(1).max(100),
  narration: videoNarrationSchema.optional(),
})

export type VideoComposition = z.infer<typeof videoCompositionSchema>
export type VideoVariable = z.infer<typeof videoVariableSchema>
export type VideoAsset = z.infer<typeof videoAssetSchema>
export type VideoScene = z.infer<typeof videoSceneSchema>
export type VideoNarration = z.infer<typeof videoNarrationSchema>
export type VideoNarrationCue = z.infer<typeof videoNarrationCueSchema>

export type ValidationSeverity = 'error' | 'warning'

export interface ValidationFinding {
  code: string
  severity: ValidationSeverity
  message: string
  path?: string
  timeMs?: number
}

export interface ValidationReport {
  ok: boolean
  findings: ValidationFinding[]
  sampledTimesMs: number[]
}

export interface SnapshotResult {
  timeMs: number
  png: Buffer
}

export interface RenderOptions {
  outputPath: string
  /** Optional local narration/music file muxed into MP4/WebM output. */
  audioPath?: string
  format?: 'mp4' | 'webm' | 'gif'
  quality?: 'draft' | 'standard' | 'high'
  variables?: Record<string, unknown>
  executablePath?: string
  ffmpegPath?: string
  onProgress?: (progress: { frame: number; totalFrames: number }) => void
}

export interface RenderResult {
  outputPath: string
  format: 'mp4' | 'webm' | 'gif'
  frameCount: number
  durationMs: number
  bytes: number
}

export interface QualityMetric {
  id: string
  score: number
  maxScore: number
  message: string
}

export interface SceneQualitySummary {
  id: string
  label?: string
  layout?: VideoScene['layout']
  cueCount: number
  domNodes: number
  svgCount: number
  svgPrimitiveCount: number
  mediaCount: number
  scriptBytes: number
  visualChange?: number
}

export interface QualityReport {
  ok: boolean
  score: number
  minimumScore: number
  metrics: QualityMetric[]
  findings: ValidationFinding[]
  scenes: SceneQualitySummary[]
  sampledTimesMs: number[]
}

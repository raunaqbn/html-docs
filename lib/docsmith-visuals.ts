/**
 * Deterministic visual blocks for Docsmith.
 *
 * The model supplies meaning (labels, values, relationships); this renderer
 * owns presentation. Keeping that boundary here gives region and structured
 * documents the same visual language, makes the output testable, and avoids
 * asking a model to improvise a large inline-style/SVG payload on every turn.
 */

export const DOCSMITH_VISUAL_KINDS = [
  'callout',
  'metrics',
  'flow',
  'timeline',
  'comparison',
  'matrix',
] as const

export type DocsmithVisualKind = (typeof DOCSMITH_VISUAL_KINDS)[number]
export type DocsmithVisualTone =
  | 'ink'
  | 'ocean'
  | 'forest'
  | 'amber'
  | 'plum'
  | 'rose'

export interface DocsmithVisualItem {
  label?: string
  title?: string
  value?: string
  detail?: string
  status?: string
  left?: string
  right?: string
}

export interface DocsmithVisualRow {
  label: string
  values: string[]
}

export interface DocsmithVisualSpec {
  kind: DocsmithVisualKind
  title: string
  eyebrow?: string
  summary?: string
  tone?: DocsmithVisualTone
  items?: DocsmithVisualItem[]
  columns?: string[]
  rows?: DocsmithVisualRow[]
  note?: string
}

const PALETTES: Record<
  DocsmithVisualTone,
  {
    ink: string
    muted: string
    accent: string
    accentDeep: string
    tint: string
    surface: string
    border: string
  }
> = {
  ink: {
    ink: '#172033',
    muted: '#627087',
    accent: '#52616f',
    accentDeep: '#263444',
    tint: '#f0f3f6',
    surface: '#fbfcfd',
    border: '#d9e0e7',
  },
  ocean: {
    ink: '#102a43',
    muted: '#587189',
    accent: '#148aa8',
    accentDeep: '#0b5f73',
    tint: '#e7f7fa',
    surface: '#f8fcfd',
    border: '#b9e1e8',
  },
  forest: {
    ink: '#17352a',
    muted: '#5e756b',
    accent: '#2f8f68',
    accentDeep: '#176044',
    tint: '#eaf7f0',
    surface: '#f9fcfa',
    border: '#bfe3cf',
  },
  amber: {
    ink: '#3b2a0f',
    muted: '#7c6a4c',
    accent: '#d58b16',
    accentDeep: '#925c08',
    tint: '#fff5dc',
    surface: '#fffdf8',
    border: '#efd59c',
  },
  plum: {
    ink: '#32213f',
    muted: '#75627f',
    accent: '#8a55a8',
    accentDeep: '#603879',
    tint: '#f5edf9',
    surface: '#fdfafd',
    border: '#dec8e9',
  },
  rose: {
    ink: '#40202a',
    muted: '#80636b',
    accent: '#c65775',
    accentDeep: '#8a334d',
    tint: '#fceef2',
    surface: '#fffafb',
    border: '#efc9d4',
  },
}

const MAX_ITEMS = 12
const MAX_ROWS = 16
const MAX_COLUMNS = 6
const MAX_TEXT = 1_200

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string'
    ? value.trim().slice(0, MAX_TEXT)
    : fallback
}

function escapeHtml(value: unknown): string {
  return text(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function normalizeTone(value: unknown): DocsmithVisualTone {
  return typeof value === 'string' && value in PALETTES
    ? (value as DocsmithVisualTone)
    : 'ocean'
}

function normalizeItems(value: unknown): DocsmithVisualItem[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, MAX_ITEMS).map((raw) => {
    const item =
      raw && typeof raw === 'object'
        ? (raw as Record<string, unknown>)
        : {}
    return {
      label: text(item.label),
      title: text(item.title),
      value: text(item.value),
      detail: text(item.detail),
      status: text(item.status),
      left: text(item.left),
      right: text(item.right),
    }
  })
}

export function normalizeDocsmithVisualSpec(
  value: unknown,
): DocsmithVisualSpec {
  if (!value || typeof value !== 'object') {
    throw new Error('A visual specification must be an object.')
  }
  const raw = value as Record<string, unknown>
  const kind = text(raw.kind) as DocsmithVisualKind
  if (!DOCSMITH_VISUAL_KINDS.includes(kind)) {
    throw new Error(`Unsupported Docsmith visual kind "${kind || 'unknown'}".`)
  }
  const title = text(raw.title)
  if (!title) throw new Error('A visual requires a title.')

  const columns = Array.isArray(raw.columns)
    ? raw.columns.slice(0, MAX_COLUMNS).map((column) => text(column))
    : []
  const rows = Array.isArray(raw.rows)
    ? raw.rows.slice(0, MAX_ROWS).map((row) => {
        const record =
          row && typeof row === 'object'
            ? (row as Record<string, unknown>)
            : {}
        return {
          label: text(record.label),
          values: Array.isArray(record.values)
            ? record.values
                .slice(0, Math.max(1, columns.length))
                .map((cell) => text(cell))
            : [],
        }
      })
    : []

  if (kind === 'matrix' && (!columns.length || !rows.length)) {
    throw new Error('A matrix requires columns and rows.')
  }

  return {
    kind,
    title,
    eyebrow: text(raw.eyebrow),
    summary: text(raw.summary),
    tone: normalizeTone(raw.tone),
    items: normalizeItems(raw.items),
    columns,
    rows,
    note: text(raw.note),
  }
}

function header(spec: DocsmithVisualSpec, palette: (typeof PALETTES)[DocsmithVisualTone]) {
  const eyebrow = spec.eyebrow
    ? `<div style="font-size:11px;line-height:1.2;font-weight:750;letter-spacing:.13em;text-transform:uppercase;color:${palette.accentDeep};margin:0 0 8px">${escapeHtml(spec.eyebrow)}</div>`
    : ''
  const summary = spec.summary
    ? `<div style="font-size:14px;line-height:1.55;color:${palette.muted};max-width:68ch;margin-top:7px">${escapeHtml(spec.summary)}</div>`
    : ''
  return `${eyebrow}<div style="font-size:20px;line-height:1.2;font-weight:760;letter-spacing:-.02em;color:${palette.ink}">${escapeHtml(spec.title)}</div>${summary}`
}

function note(spec: DocsmithVisualSpec, palette: (typeof PALETTES)[DocsmithVisualTone]) {
  return spec.note
    ? `<div style="margin-top:16px;padding-top:12px;border-top:1px solid ${palette.border};font-size:12px;line-height:1.5;color:${palette.muted}"><strong style="color:${palette.ink}">Note:</strong> ${escapeHtml(spec.note)}</div>`
    : ''
}

function renderCallout(
  spec: DocsmithVisualSpec,
  palette: (typeof PALETTES)[DocsmithVisualTone],
) {
  const first = spec.items?.[0]
  const body =
    first?.detail || first?.title || spec.summary || 'Add supporting detail.'
  return `<div style="display:grid;grid-template-columns:5px minmax(0,1fr);gap:16px;align-items:stretch"><div style="border-radius:999px;background:${palette.accent}"></div><div>${header(spec, palette)}<div style="margin-top:12px;font-size:15px;line-height:1.65;color:${palette.ink}">${escapeHtml(body)}</div></div></div>${note(spec, palette)}`
}

function renderMetrics(
  spec: DocsmithVisualSpec,
  palette: (typeof PALETTES)[DocsmithVisualTone],
) {
  const items = (spec.items || []).slice(0, 6)
  const cards = items
    .map(
      (item) => `<div style="min-width:0;padding:15px 16px;border:1px solid ${palette.border};border-radius:14px;background:#fff">
        <div style="font-size:11px;line-height:1.25;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${palette.muted}">${escapeHtml(item.label || item.title || 'Metric')}</div>
        <div style="margin-top:8px;font-size:25px;line-height:1;font-weight:780;letter-spacing:-.03em;color:${palette.ink};font-variant-numeric:tabular-nums">${escapeHtml(item.value || '—')}</div>
        ${item.detail ? `<div style="margin-top:7px;font-size:12px;line-height:1.45;color:${palette.muted}">${escapeHtml(item.detail)}</div>` : ''}
      </div>`,
    )
    .join('')
  return `${header(spec, palette)}<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin-top:16px">${cards}</div>${note(spec, palette)}`
}

function renderFlow(
  spec: DocsmithVisualSpec,
  palette: (typeof PALETTES)[DocsmithVisualTone],
) {
  const items = (spec.items || []).slice(0, 7)
  const steps = items
    .map(
      (item, index) => `<div style="display:grid;grid-template-columns:34px minmax(0,1fr);gap:12px;position:relative">
        <div style="position:relative;z-index:1;width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:${palette.accent};color:#fff;font-size:12px;font-weight:800;box-shadow:0 0 0 5px ${palette.tint}">${index + 1}</div>
        <div style="padding:7px 12px 13px;border-bottom:1px solid ${palette.border}">
          <div style="font-size:14px;line-height:1.35;font-weight:720;color:${palette.ink}">${escapeHtml(item.title || item.label || `Step ${index + 1}`)}</div>
          ${item.detail ? `<div style="margin-top:4px;font-size:12px;line-height:1.5;color:${palette.muted}">${escapeHtml(item.detail)}</div>` : ''}
          ${item.status ? `<div style="display:inline-block;margin-top:7px;padding:3px 8px;border-radius:999px;background:${palette.tint};color:${palette.accentDeep};font-size:10px;line-height:1.2;font-weight:750;letter-spacing:.04em;text-transform:uppercase">${escapeHtml(item.status)}</div>` : ''}
        </div>
        ${index < items.length - 1 ? `<div style="position:absolute;left:16px;top:34px;bottom:-2px;width:2px;background:${palette.border}"></div>` : ''}
      </div>`,
    )
    .join('')
  return `${header(spec, palette)}<div style="display:grid;gap:3px;margin-top:18px">${steps}</div>${note(spec, palette)}`
}

function renderTimeline(
  spec: DocsmithVisualSpec,
  palette: (typeof PALETTES)[DocsmithVisualTone],
) {
  const items = (spec.items || []).slice(0, 8)
  const events = items
    .map(
      (item) => `<div style="min-width:150px;padding:14px;border:1px solid ${palette.border};border-top:4px solid ${palette.accent};border-radius:0 0 12px 12px;background:#fff">
        <div style="font-size:10px;font-weight:780;letter-spacing:.08em;text-transform:uppercase;color:${palette.accentDeep}">${escapeHtml(item.label || item.status || '')}</div>
        <div style="margin-top:6px;font-size:14px;line-height:1.35;font-weight:720;color:${palette.ink}">${escapeHtml(item.title || 'Milestone')}</div>
        ${item.detail ? `<div style="margin-top:6px;font-size:12px;line-height:1.45;color:${palette.muted}">${escapeHtml(item.detail)}</div>` : ''}
      </div>`,
    )
    .join('')
  return `${header(spec, palette)}<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:18px;padding-top:13px;border-top:2px solid ${palette.border}">${events}</div>${note(spec, palette)}`
}

function renderComparison(
  spec: DocsmithVisualSpec,
  palette: (typeof PALETTES)[DocsmithVisualTone],
) {
  const items = (spec.items || []).slice(0, 4)
  const options = items
    .map(
      (item, index) => `<div style="padding:16px;border:1px solid ${index === 0 ? palette.accent : palette.border};border-radius:14px;background:${index === 0 ? palette.tint : '#fff'}">
        <div style="font-size:11px;font-weight:760;letter-spacing:.08em;text-transform:uppercase;color:${index === 0 ? palette.accentDeep : palette.muted}">${escapeHtml(item.label || (index === 0 ? 'Recommended' : `Option ${index + 1}`))}</div>
        <div style="margin-top:7px;font-size:16px;line-height:1.3;font-weight:740;color:${palette.ink}">${escapeHtml(item.title || item.value || 'Option')}</div>
        ${item.detail ? `<div style="margin-top:7px;font-size:12px;line-height:1.5;color:${palette.muted}">${escapeHtml(item.detail)}</div>` : ''}
        ${item.left ? `<div style="margin-top:10px;font-size:12px;line-height:1.45;color:${palette.ink}"><strong>Strength:</strong> ${escapeHtml(item.left)}</div>` : ''}
        ${item.right ? `<div style="margin-top:5px;font-size:12px;line-height:1.45;color:${palette.ink}"><strong>Trade-off:</strong> ${escapeHtml(item.right)}</div>` : ''}
      </div>`,
    )
    .join('')
  return `${header(spec, palette)}<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-top:16px">${options}</div>${note(spec, palette)}`
}

function renderMatrix(
  spec: DocsmithVisualSpec,
  palette: (typeof PALETTES)[DocsmithVisualTone],
) {
  const columns = spec.columns || []
  const heading = columns
    .map(
      (column) => `<th style="padding:10px 12px;text-align:left;font-size:11px;line-height:1.25;font-weight:760;letter-spacing:.05em;text-transform:uppercase;color:${palette.accentDeep};background:${palette.tint};border-bottom:1px solid ${palette.border}">${escapeHtml(column)}</th>`,
    )
    .join('')
  const rows = (spec.rows || [])
    .map(
      (row) => `<tr><th style="padding:10px 12px;text-align:left;vertical-align:top;font-size:12px;line-height:1.4;font-weight:720;color:${palette.ink};border-bottom:1px solid ${palette.border};background:${palette.surface}">${escapeHtml(row.label)}</th>${columns
        .map(
          (_, index) => `<td style="padding:10px 12px;vertical-align:top;font-size:12px;line-height:1.45;color:${palette.ink};border-bottom:1px solid ${palette.border};background:#fff">${escapeHtml(row.values[index] || '—')}</td>`,
        )
        .join('')}</tr>`,
    )
    .join('')
  return `${header(spec, palette)}<div style="overflow-x:auto;margin-top:16px;border:1px solid ${palette.border};border-radius:12px"><table style="width:100%;min-width:520px;border-collapse:collapse;table-layout:fixed"><thead><tr><th style="padding:10px 12px;background:${palette.tint};border-bottom:1px solid ${palette.border}"></th>${heading}</tr></thead><tbody>${rows}</tbody></table></div>${note(spec, palette)}`
}

/**
 * Render one complete, self-contained visual block. The returned string is
 * safe to use as a structured htmlBlock source or as the inner HTML of a
 * region `div`; all model-authored strings are escaped.
 */
export function renderDocsmithVisual(value: unknown): string {
  const spec = normalizeDocsmithVisualSpec(value)
  const palette = PALETTES[spec.tone || 'ocean']
  const body =
    spec.kind === 'callout'
      ? renderCallout(spec, palette)
      : spec.kind === 'metrics'
        ? renderMetrics(spec, palette)
        : spec.kind === 'flow'
          ? renderFlow(spec, palette)
          : spec.kind === 'timeline'
            ? renderTimeline(spec, palette)
            : spec.kind === 'comparison'
              ? renderComparison(spec, palette)
              : renderMatrix(spec, palette)

  return `<div data-docsmith-visual="${spec.kind}" data-docsmith-tone="${spec.tone}" style="box-sizing:border-box;width:100%;margin:18px 0;padding:20px;border:1px solid ${palette.border};border-radius:18px;background:${palette.surface};box-shadow:0 12px 30px rgba(23,32,51,.07);font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">${body}</div>`
}

export function docsmithVisualLabel(value: unknown): string {
  const spec = normalizeDocsmithVisualSpec(value)
  return `${spec.kind}: ${spec.title}`
}

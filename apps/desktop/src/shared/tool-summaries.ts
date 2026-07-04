/**
 * One-line summaries of agent tool calls for activity feeds. Port of the
 * canvas hooks' summarize() (.claude/hooks/canvas-activity.mjs) so the
 * desktop and the cloud canvas describe tool activity identically.
 * Dependency-free: imported by main and renderer.
 */

function basename(p: unknown): string {
  return p ? String(p).split('/').pop()! : ''
}

export function summarizeToolUse(tool: string, input: Record<string, unknown> = {}): string {
  switch (tool) {
    case 'Bash': {
      const cmd = String(input.command || '')
        .replace(/\s+/g, ' ')
        .trim()
      return cmd.length > 54 ? `${cmd.slice(0, 54)}…` : cmd
    }
    case 'Edit':
    case 'Write':
    case 'Read':
    case 'NotebookEdit':
      return basename(input.file_path || input.notebook_path)
    case 'Grep':
      return input.pattern ? `"${String(input.pattern).slice(0, 40)}"` : ''
    case 'Glob':
      return String(input.pattern || '')
    case 'Agent':
    case 'Task':
      return String(input.description || '')
    case 'TodoWrite':
      return `plan updated (${(Array.isArray(input.todos) ? input.todos : []).length} items)`
    case 'TaskCreate':
      return String(input.subject || '')
    case 'TaskUpdate':
      return `#${input.taskId || '?'} → ${input.status || 'updated'}`
    case 'WebFetch':
    case 'WebSearch':
      return String(input.url || input.query || '').slice(0, 50)
    default:
      return ''
  }
}

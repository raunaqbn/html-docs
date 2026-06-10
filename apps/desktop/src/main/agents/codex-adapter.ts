/**
 * Codex CLI adapter — skeleton. Codex's `exec --json` emits one JSON event
 * stream per turn and exits, so the process model is per-turn rather than
 * long-lived; resume goes through `codex exec resume <id>`. Untested on
 * this machine (no codex install) — detect() gates it in the UI.
 */

import { execFile } from 'node:child_process'
import type { AgentAdapter, AgentProcess, AgentStartOpts } from './types'

export const codexAdapter: AgentAdapter = {
  id: 'codex',

  detect() {
    return new Promise((resolve) => {
      execFile('codex', ['--version'], (err, stdout) => {
        if (err) resolve({ available: false })
        else resolve({ available: true, version: stdout.trim() })
      })
    })
  },

  start(_opts: AgentStartOpts): AgentProcess {
    throw new Error('Codex adapter not implemented yet — install codex and check back')
  },
}

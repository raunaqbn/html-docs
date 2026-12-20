/**
 * Steering bridge, desktop side. You cannot inject input into a running
 * interactive `claude` process — instead the app appends messages to an
 * append-only NDJSON file (.claude/canvas/steering/<sessionId>.jsonl) that
 * the Session Canvas hooks consume at their next execution point (next
 * PostToolUse mid-turn, the Stop boundary, or the next UserPromptSubmit for
 * idle sessions) and ack by adding the message id to state.seen in
 * .claude/canvas/state/<sessionId>.json. The desktop NEVER writes the state
 * file — the steering file is append-only, so there is no cross-process
 * write race.
 */

import { promises as fs } from 'node:fs'
import { randomUUID } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import type { SteeringMessage } from '../../shared/ipc-contract'

function steeringFile(vaultRoot: string, sessionId: string): string {
  return path.join(vaultRoot, '.claude', 'canvas', 'steering', `${sessionId}.jsonl`)
}

function statePath(vaultRoot: string, sessionId: string): string {
  return path.join(vaultRoot, '.claude', 'canvas', 'state', `${sessionId}.json`)
}

/** Hooks are installed for this session iff its canvas state file exists. */
export async function hasSteeringBridge(vaultRoot: string, sessionId: string): Promise<boolean> {
  try {
    await fs.access(statePath(vaultRoot, sessionId))
    return true
  } catch {
    return false
  }
}

export async function sendSteering(
  vaultRoot: string,
  sessionId: string,
  text: string,
): Promise<SteeringMessage> {
  const msg = {
    id: `local:${randomUUID().slice(0, 12)}`,
    ts: new Date().toISOString(),
    author: `${os.userInfo().username} (desktop)`,
    text,
  }
  const file = steeringFile(vaultRoot, sessionId)
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
  await fs.appendFile(file, JSON.stringify(msg) + '\n', { mode: 0o600 })
  return { ...msg, delivered: false }
}

/** All steering messages for a session with delivery status (id ∈ state.seen). */
export async function listSteering(
  vaultRoot: string,
  sessionId: string,
): Promise<SteeringMessage[]> {
  let raw: string
  try {
    raw = await fs.readFile(steeringFile(vaultRoot, sessionId), 'utf8')
  } catch {
    return []
  }
  let seen = new Set<string>()
  try {
    const state = JSON.parse(await fs.readFile(statePath(vaultRoot, sessionId), 'utf8'))
    if (Array.isArray(state?.seen)) seen = new Set(state.seen)
  } catch {
    // no state yet — everything is queued
  }
  const out: SteeringMessage[] = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    try {
      const msg = JSON.parse(line)
      if (msg?.id && msg?.text) {
        out.push({
          id: msg.id,
          ts: msg.ts ?? '',
          author: msg.author ?? 'desktop',
          text: msg.text,
          delivered: seen.has(msg.id),
        })
      }
    } catch {
      // partial trailing line
    }
  }
  return out
}

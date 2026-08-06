/**
 * Agent adapter abstraction. Claude Code, Codex, and Pi speak different wire
 * protocols but all surface as an AgentProcess emitting AgentEvents.
 */

export type PermissionMode = 'plan' | 'default' | 'acceptEdits' | 'bypassPermissions'

export interface AgentStartOpts {
  /** Working directory for the agent — the vault root, so file edits land
   *  on vault docs and the watcher streams them into the editor. */
  cwd: string
  permissionMode: PermissionMode
  resumeSessionId?: string
  model?: string
  /** Extra system prompt (plan-doc conventions etc.). */
  systemPromptAppend?: string
  /** Absolute path to the one document an API-backed Docsmith session may
   * read and edit. Omitted for ordinary conversational API sessions. */
  documentPath?: string
  /** Restrict/expand the tool surface (→ --allowedTools/--disallowedTools). */
  allowedTools?: string[]
  disallowedTools?: string[]
}

export interface AgentAdapter {
  readonly id: 'claude' | 'codex' | 'pi' | 'openai-compatible'
  detect(): Promise<{ available: boolean; version?: string }>
  start(opts: AgentStartOpts): AgentProcess
}

export interface AgentImageInput {
  name: string
  mediaType: string
  /** base64, no data: URI prefix */
  data: string
}

export interface AgentProcess {
  send(text: string, images?: AgentImageInput[]): void
  interrupt(): void
  kill(): void
  onEvent(cb: (e: AgentEvent) => void): () => void
}

export type AgentEvent =
  | { type: 'session-started'; sessionId: string; model?: string }
  | { type: 'text-delta'; text: string }
  | { type: 'assistant-message'; text: string }
  | {
      type: 'tool-use'
      toolName: string
      inputPreview: string
      toolUseId: string
      /** Full tool input for a whitelist of plan/deliverable-relevant tools
       *  (TodoWrite, Write, Edit) — undefined otherwise to keep events lean. */
      input?: unknown
    }
  | { type: 'tool-result'; toolUseId: string; isError: boolean }
  | {
      type: 'turn-complete'
      isError: boolean
      resultText: string
      sessionId: string
      costUsd?: number
      durationMs?: number
    }
  | { type: 'stderr'; text: string }
  | { type: 'exit'; code: number | null }

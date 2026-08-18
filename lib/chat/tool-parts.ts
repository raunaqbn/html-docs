import type { UIMessage } from 'ai'

type MutableToolPart = {
  type?: string
  state?: string
  input?: unknown
  output?: unknown
}

function isToolPart(part: unknown): part is MutableToolPart {
  const candidate = part as MutableToolPart
  return typeof candidate?.type === 'string' && candidate.type.startsWith('tool-')
}

/**
 * Make a stored conversation replayable to the model.
 *
 * Two things can be wrong with a persisted tool part:
 *
 * 1. It has no result. Client tools (proposeEdits, insertBlocks, …) never
 *    produce one — the human accepts or rejects the card, and the model is
 *    deliberately not told which. `convertToModelMessages` refuses a tool call
 *    with no result, so a placeholder result stands in for it.
 *
 * 2. It has no arguments. If a turn was interrupted while the model was still
 *    streaming a tool call — the host stopped it, navigated away, or the
 *    connection dropped — the part is persisted in `input-streaming` with
 *    `input` still undefined. Backfilling a result onto that produces a
 *    `function_call` with no `arguments`, and the provider rejects the whole
 *    request with "Missing required parameter: 'input[N].arguments'", which
 *    breaks every subsequent message in that document rather than just the
 *    interrupted one. A call that never finished being requested did not
 *    happen, so it is dropped instead.
 *
 * Message count is preserved — callers index into this array by position
 * against the original.
 */
export function backfillToolParts(messages: UIMessage[]): UIMessage[] {
  return messages.map((message) => {
    if (message.role !== 'assistant' || !Array.isArray(message.parts)) {
      return message
    }

    let touched = false
    const parts: unknown[] = []

    for (const part of message.parts) {
      if (!isToolPart(part)) {
        parts.push(part)
        continue
      }

      // An incomplete request, not a request that failed. There is nothing
      // faithful to send, so it leaves no trace in the replayed conversation.
      if (part.input === undefined || part.state === 'input-streaming') {
        touched = true
        continue
      }

      if (
        part.state !== 'output-available' &&
        part.state !== 'output-error' &&
        part.output === undefined
      ) {
        touched = true
        parts.push({ ...part, state: 'output-available', output: { delivered: true } })
        continue
      }

      parts.push(part)
    }

    return touched ? ({ ...message, parts } as UIMessage) : message
  })
}

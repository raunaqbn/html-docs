/**
 * Shell-style prompt history for the chat composers.
 *
 * The state is deliberately pure so the arrow-key behaviour can be tested
 * without a DOM: `entries` is oldest-first, `index` is how many steps back from
 * the live draft we have walked (0 = editing the draft), and `draft` holds the
 * text that was in the box when navigation started so Down can restore it.
 */
export type PromptHistory = {
  entries: string[]
  index: number
  draft: string
}

/** How many prompts we keep per session. Plenty for a sitting, bounded memory. */
export const PROMPT_HISTORY_LIMIT = 100

export const emptyPromptHistory: PromptHistory = {
  entries: [],
  index: 0,
  draft: '',
}

/**
 * Record a sent prompt. Blank prompts are ignored, and re-sending the most
 * recent prompt does not add a duplicate entry — either way the cursor returns
 * to the live draft.
 */
export function recordPrompt(state: PromptHistory, prompt: string): PromptHistory {
  const trimmed = prompt.trim()
  if (!trimmed) return { ...state, index: 0, draft: '' }

  const entries =
    state.entries[state.entries.length - 1] === trimmed
      ? state.entries
      : [...state.entries, trimmed].slice(-PROMPT_HISTORY_LIMIT)

  return { entries, index: 0, draft: '' }
}

/**
 * Walk one step towards older prompts. Returns `null` when there is nothing
 * older, so the caller can leave the key event alone.
 */
export function navigatePrev(
  state: PromptHistory,
  currentValue: string,
): { state: PromptHistory; value: string } | null {
  if (state.index >= state.entries.length) return null

  const draft = state.index === 0 ? currentValue : state.draft
  const index = state.index + 1
  return {
    state: { ...state, index, draft },
    value: state.entries[state.entries.length - index],
  }
}

/**
 * Walk one step towards newer prompts, landing back on the saved draft after
 * the newest entry. Returns `null` when we are already on the draft.
 */
export function navigateNext(
  state: PromptHistory,
): { state: PromptHistory; value: string } | null {
  if (state.index === 0) return null

  const index = state.index - 1
  if (index === 0) {
    return { state: { ...state, index: 0, draft: '' }, value: state.draft }
  }
  return {
    state: { ...state, index },
    value: state.entries[state.entries.length - index],
  }
}

/**
 * Typing in the box abandons history navigation — the newly typed text becomes
 * the draft again so a later Up starts from the newest prompt.
 */
export function resetNavigation(state: PromptHistory): PromptHistory {
  return state.index === 0 ? state : { ...state, index: 0, draft: '' }
}

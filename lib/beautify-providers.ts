// Model / inference-API providers available to the "Beautify with AI" flow.
// Shared between the client dialog (the dropdown) and the server action that
// dispatches the redesign request, so the two never drift apart.

export type BeautifyProviderId = 'openai' | 'openinfer' | 'claude'

export type BeautifyProvider = {
  id: BeautifyProviderId
  label: string
  /** Short helper text shown under the option. */
  description: string
}

export const BEAUTIFY_PROVIDERS: BeautifyProvider[] = [
  {
    id: 'openai',
    label: 'OpenAI (default)',
    description: 'GPT via the Chat Completions API.',
  },
  {
    id: 'claude',
    label: 'Claude (Anthropic)',
    description: 'Claude Opus via the Messages API.',
  },
  {
    id: 'openinfer',
    label: 'OpenInfer (@oi/beta)',
    description: 'OpenInfer Responses API (streaming).',
  },
]

export const DEFAULT_BEAUTIFY_PROVIDER: BeautifyProviderId = 'openai'

const PROVIDER_IDS = new Set<string>(BEAUTIFY_PROVIDERS.map((p) => p.id))

export function isBeautifyProviderId(value: unknown): value is BeautifyProviderId {
  return typeof value === 'string' && PROVIDER_IDS.has(value)
}

export function getBeautifyProvider(id: BeautifyProviderId): BeautifyProvider {
  return BEAUTIFY_PROVIDERS.find((p) => p.id === id) ?? BEAUTIFY_PROVIDERS[0]
}

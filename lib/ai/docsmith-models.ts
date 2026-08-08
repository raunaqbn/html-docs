export const DEFAULT_DOCSMITH_MODEL = 'muse-spark-1.2-contributor'

export type DocsmithModelOption = {
  id: string
  label: string
  provider: string
  tag?: string
  description?: string
}

export const DOCSMITH_MODELS: readonly DocsmithModelOption[] = [
  {
    id: DEFAULT_DOCSMITH_MODEL,
    label: 'Muse Spark 1.2 Contributor',
    provider: 'Meta Contributor',
    tag: 'lowest cost',
    description:
      'Lowest-cost Muse tier. Prompts and responses may be used to improve Meta models.',
  },
  { id: 'muse-spark-1.2', label: 'Muse Spark 1.2', provider: 'Meta', tag: 'private' },
  { id: 'gpt-5.5', label: 'GPT-5.5', provider: 'OpenAI' },
  { id: 'gpt-4.1', label: 'GPT-4.1', provider: 'OpenAI' },
  { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini', provider: 'OpenAI', tag: 'fast' },
  { id: 'o3', label: 'o3', provider: 'OpenAI', tag: 'reasoning' },
  { id: 'o4-mini', label: 'o4 Mini', provider: 'OpenAI', tag: 'reasoning' },
  { id: '@oi/beta', label: 'OpenInfer Beta', provider: 'OpenInfer' },
] as const

export type DocsmithProvider = 'meta' | 'openai' | 'openinfer'

export function docsmithProviderForModel(model: string): DocsmithProvider {
  if (model.startsWith('muse-spark-')) return 'meta'
  if (model.startsWith('@oi/')) return 'openinfer'
  return 'openai'
}

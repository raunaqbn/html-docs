import 'server-only'

import { createOpenAI, openai } from '@ai-sdk/openai'
import { generateText } from 'ai'
import type { RetrievedChunk } from '@/lib/search/retrieve'
import {
  buildKnowledgePrompt,
  extractiveKnowledgeAnswer,
  prepareKnowledgeSources,
  stripInvalidCitations,
  type KnowledgeAnswerSource,
} from '@/lib/search/answer-core'

export type { KnowledgeAnswerSource } from '@/lib/search/answer-core'

export interface KnowledgeAnswer {
  answer: string
  sources: KnowledgeAnswerSource[]
  mode: 'generated' | 'extractive'
}

function configuredAnswerModel() {
  if (process.env.OPENAI_API_KEY) {
    return openai(process.env.OPENAI_WORKSPACE_ASK_MODEL || 'gpt-4o-mini')
  }
  if (process.env.MODEL_API_KEY) {
    const meta = createOpenAI({
      baseURL: 'https://api.meta.ai/v1',
      apiKey: process.env.MODEL_API_KEY,
    })
    return meta.chat(process.env.WORKSPACE_ASK_MODEL || 'muse-spark-1.2')
  }
  return null
}

export async function answerFromKnowledge(
  question: string,
  hits: RetrievedChunk[],
  options: { conversation?: string } = {},
): Promise<KnowledgeAnswer> {
  const sources = prepareKnowledgeSources(hits)
  const model = configuredAnswerModel()
  if (!sources.length || !model) {
    return { answer: extractiveKnowledgeAnswer(sources), sources, mode: 'extractive' }
  }

  try {
    const result = await generateText({
      model,
      temperature: 0.1,
      maxOutputTokens: 900,
      prompt: buildKnowledgePrompt(question, sources, options.conversation),
    })
    const answer = stripInvalidCitations(result.text.trim(), sources.length)
    return {
      answer: answer || extractiveKnowledgeAnswer(sources),
      sources,
      mode: answer ? 'generated' : 'extractive',
    }
  } catch (error) {
    console.error('[workspace-ask] generation failed, using extractive answer:', error)
    return { answer: extractiveKnowledgeAnswer(sources), sources, mode: 'extractive' }
  }
}

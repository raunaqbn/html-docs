import 'server-only'

import { openai } from '@ai-sdk/openai'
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

export async function answerFromKnowledge(
  question: string,
  hits: RetrievedChunk[],
): Promise<KnowledgeAnswer> {
  const sources = prepareKnowledgeSources(hits)
  if (!sources.length || !process.env.OPENAI_API_KEY) {
    return { answer: extractiveKnowledgeAnswer(sources), sources, mode: 'extractive' }
  }

  try {
    const result = await generateText({
      model: openai(process.env.OPENAI_WORKSPACE_ASK_MODEL || 'gpt-4o-mini'),
      temperature: 0.1,
      maxOutputTokens: 900,
      prompt: buildKnowledgePrompt(question, sources),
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

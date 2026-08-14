import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const root = process.cwd()

test('Workspace Ask surface includes answers, citations, history, status, and feedback', async () => {
  const source = await readFile(
    path.join(root, 'components/workspace-search.tsx'),
    'utf8',
  )
  for (const requirement of [
    'Ask your workspace',
    '/api/workspaces/${workspace.id}/ask',
    'Recent questions',
    'citedAnswer',
    'setWorkspaceAskFeedback',
    'lastIndexedAt',
    'Search sources',
  ]) {
    assert.ok(source.includes(requirement), `missing Workspace Ask contract: ${requirement}`)
  }
})

test('personal Ask HTML Docs has a dedicated chat page and sidebar entry', async () => {
  const dashboard = await readFile(path.join(root, 'app/documents/page.tsx'), 'utf8')
  const page = await readFile(path.join(root, 'app/ask/page.tsx'), 'utf8')
  const surface = await readFile(path.join(root, 'components/knowledge-chat.tsx'), 'utf8')
  const sidebar = await readFile(path.join(root, 'components/dashboard/sidebar.tsx'), 'utf8')
  const mobileNav = await readFile(path.join(root, 'components/mobile-nav.tsx'), 'utf8')
  const route = await readFile(
    path.join(root, 'app/api/knowledge/ask/route.ts'),
    'utf8',
  )
  assert.doesNotMatch(dashboard, /PersonalKnowledgeSearch/)
  assert.match(page, /KnowledgeChat/)
  assert.match(sidebar, /href="\/ask"/)
  assert.match(mobileNav, /href: '\/ask'/)
  assert.match(surface, /New conversation/)
  assert.match(surface, /Search conversations/)
  assert.match(surface, /searchPersonalKnowledgeThreads/)
  assert.match(surface, /Ask a follow-up/)
  assert.match(surface, /Conversations save automatically/)
  assert.match(surface, /setKnowledgeChatMessageFeedback/)
  assert.match(surface, /\/api\/knowledge\/ask/)
  assert.match(route, /knowledge_chat_threads/)
  assert.match(route, /knowledge_chat_messages/)
  assert.match(route, /sources: \[\]/)
  assert.match(route, /empty thread cleanup failed/)
  assert.match(route, /retrievalQuestion/)
  assert.match(route, /ownerId: user\.id/)
})

test('personal Ask migration preserves the existing one-question history', async () => {
  const migration = await readFile(
    path.join(root, 'scripts/sql/personal_knowledge_chat.sql'),
    'utf8',
  )
  assert.match(migration, /knowledge_chat_threads/)
  assert.match(migration, /knowledge_chat_messages/)
  assert.match(migration, /legacy_query_id/)
  assert.match(migration, /from workspace_ask_queries/)
  assert.match(migration, /on conflict \(legacy_query_id, role\) do nothing/)
})

test('Docsmith sends the selected knowledge scope and renders retrieved evidence', async () => {
  const panel = await readFile(
    path.join(root, 'components/chat/chat-panel.tsx'),
    'utf8',
  )
  const route = await readFile(path.join(root, 'app/api/chat/route.ts'), 'utf8')
  assert.match(panel, /Knowledge scope/)
  assert.match(panel, /Entire workspace/)
  assert.match(panel, /knowledgeScope,/)
  assert.match(panel, /tool-searchWorkspace/)
  assert.match(route, /workspaceRetrievalDenial/)
  assert.match(route, /workspaceRoleForUser/)
})

test('Workspace Ask uses the repository AI provider with an extractive fallback', async () => {
  const answer = await readFile(path.join(root, 'lib/search/answer.ts'), 'utf8')
  assert.match(answer, /OPENAI_API_KEY/)
  assert.match(answer, /MODEL_API_KEY/)
  assert.match(answer, /muse-spark-1\.2/)
  assert.match(answer, /extractiveKnowledgeAnswer/)
})

test('index migrations cover region, structured, personal, and workspace documents', async () => {
  const enqueue = await readFile(
    path.join(root, 'scripts/sql/workspace_index_enqueue.sql'),
    'utf8',
  )
  const search = await readFile(
    path.join(root, 'scripts/sql/search_workspace.sql'),
    'utf8',
  )
  const backfill = await readFile(
    path.join(root, 'scripts/sql/knowledge_backfill.sql'),
    'utf8',
  )
  const expansionBackfill = await readFile(
    path.join(root, 'scripts/sql/knowledge_chunk_expansion_backfill.sql'),
    'utf8',
  )
  assert.match(enqueue, /editable_regions_reindex_trigger/)
  assert.match(enqueue, /structured_projection_reindex_trigger/)
  assert.match(search, /search_workspace_chunks/)
  assert.match(search, /search_owner_chunks/)
  assert.match(search, /workspace_search_status/)
  assert.match(search, /owner_search_status/)
  assert.match(search, /count\(distinct c\.document_id\)/)
  assert.match(search, /list_unindexed_knowledge_documents/)
  assert.match(search, /d\.owner_id is not null or d\.workspace_id is not null/)
  assert.match(search, /coalesce\(d\.parent_document_id, d\.id\)/)
  assert.match(enqueue, /on conflict \(document_id\) where state = 'pending'/)
  assert.match(backfill, /not exists[\s\S]+document_chunks/)
  assert.match(backfill, /on conflict \(document_id\) where state = 'pending'/)
  assert.match(expansionBackfill, /having count\(\*\) = 50/)
  assert.match(expansionBackfill, /max\(c\.updated_at\) < timestamptz/)
})

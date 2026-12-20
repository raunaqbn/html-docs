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

test('personal Ask and Docsmith creation share one persistent chat surface', async () => {
  const dashboard = await readFile(path.join(root, 'app/documents/page.tsx'), 'utf8')
  const page = await readFile(path.join(root, 'app/ask/page.tsx'), 'utf8')
  const surface = await readFile(path.join(root, 'components/chat/docsmith-chat-page.tsx'), 'utf8')
  const history = await readFile(path.join(root, 'components/chat/chat-sidebar.tsx'), 'utf8')
  const appNav = await readFile(path.join(root, 'components/app-nav.tsx'), 'utf8')
  const sidebar = await readFile(path.join(root, 'components/dashboard/sidebar.tsx'), 'utf8')
  const mobileNav = await readFile(path.join(root, 'components/mobile-nav.tsx'), 'utf8')
  const route = await readFile(
    path.join(root, 'app/api/chat/create/route.ts'),
    'utf8',
  )
  assert.doesNotMatch(dashboard, /PersonalKnowledgeSearch/)
  assert.match(page, /redirect\(session \? `\/chat\?session=/)
  // The dashboard shares the top-level Docsmith link with the chat page.
  assert.match(dashboard, /<AppNav active="documents"/)
  assert.match(appNav, /href="\/chat"[^>]*>\s*Docsmith\s*<\/Link>/)
  assert.doesNotMatch(sidebar, /href="\/ask"/)
  assert.match(mobileNav, /Docsmith — ask or create/)
  assert.doesNotMatch(mobileNav, /href: '\/ask'/)
  assert.match(surface, /Ask about your docs or describe something to create/)
  assert.match(surface, /KnowledgeSearchCard/)
  assert.match(surface, /tool-searchMyDocuments/)
  assert.match(surface, /tool-createDocument/)
  assert.match(surface, /router\.replace\(`\/chat\?session=/)
  assert.match(surface, /sessionLoading/)
  assert.match(surface, /historyLoadVersion/)
  assert.match(surface, /locallyCreatedSessionId/)
  assert.match(surface, /getChatSessionCreations/)
  assert.match(surface, /recordChatSessionCreation/)
  assert.match(surface, /copyChatSessionMessagesToDocument\(sessionId, doc\.id\)\.catch/)
  assert.match(surface, /mobilePreviewDoc/)
  assert.match(surface, /<Sheet open=\{mobileHistoryOpen\}/)
  assert.match(surface, /Promise<boolean>/)
  assert.match(history, /Search conversations/)
  assert.match(history, /Previous 7 days/)
  assert.match(history, /line-clamp-2/)
  assert.match(history, /DropdownMenuTrigger/)
  assert.match(history, /session\.match_preview/)
  assert.match(history, /aria-current=\{active \? 'page'/)
  assert.match(surface, /activeSessionTitle \|\| 'New conversation'/)
  assert.match(surface, /window\.innerWidth < 1024/)
  assert.match(surface, /<AppNav active="chat"/)
  assert.match(surface, /Back to document library/)
  assert.match(appNav, /href="\/documents"/)
  assert.match(appNav, /active === 'chat'/)
  assert.match(history, /updateChatSessionTitle/)
  assert.match(history, /This cannot be undone/)
  assert.match(route, /searchMyDocuments: tool/)
  assert.match(route, /createDocument: tool/)
  assert.match(route, /ownerId: userId/)
  assert.match(route, /stepCountIs\(5\)/)
  assert.match(route, /Attach at most 8 sources/)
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

  const merge = await readFile(
    path.join(root, 'scripts/sql/merge_knowledge_chat_into_docsmith.sql'),
    'utf8',
  )
  assert.match(merge, /insert into chat_sessions/)
  assert.match(merge, /insert into chat_session_messages/)
  assert.match(merge, /tool-searchMyDocuments/)
  assert.match(merge, /on conflict \(id\) do nothing/)

  const creations = await readFile(
    path.join(root, 'scripts/sql/chat_session_creations.sql'),
    'utf8',
  )
  assert.match(creations, /create table if not exists chat_session_creations/)
  assert.match(creations, /unique \(session_id, tool_call_id\)/)
})

test('Docsmith sends the selected knowledge scope and renders retrieved evidence', async () => {
  const panel = await readFile(
    path.join(root, 'components/chat/chat-panel.tsx'),
    'utf8',
  )
  const scopeSelector = await readFile(
    path.join(root, 'components/chat/knowledge-scope-selector.tsx'),
    'utf8',
  )
  const route = await readFile(path.join(root, 'app/api/chat/route.ts'), 'utf8')
  assert.match(scopeSelector, /Knowledge scope/)
  assert.match(scopeSelector, /All my documents/)
  assert.match(scopeSelector, /Team workspace/)
  assert.match(scopeSelector, /Internet \+ this doc/)
  assert.match(panel, /knowledgeScope,/)
  assert.match(panel, /tool-searchLibrary/)
  assert.match(panel, /tool-searchWorkspace/)
  assert.match(panel, /source-url/)
  assert.match(route, /libraryRetrievalDenial/)
  assert.match(route, /workspaceRetrievalDenial/)
  assert.match(route, /workspaceRoleForUser/)
  assert.match(route, /knowledgeScope === 'internet'/)
})

test('Docsmith can render safe visual explanations directly in chat', async () => {
  const panel = await readFile(
    path.join(root, 'components/chat/chat-panel.tsx'),
    'utf8',
  )
  const inlineVisual = await readFile(
    path.join(root, 'components/chat/inline-chat-visual.tsx'),
    'utf8',
  )
  const route = await readFile(path.join(root, 'app/api/chat/route.ts'), 'utf8')
  assert.match(route, /showVisual: tool/)
  assert.match(route, /directly in the conversation without editing the document/)
  assert.match(panel, /tool-showVisual/)
  assert.match(inlineVisual, /renderDocsmithVisual\(spec\)/)
  assert.match(inlineVisual, /Raw model HTML never reaches the chat/)
})

test('Workspace Ask uses the repository AI provider with an extractive fallback', async () => {
  const answer = await readFile(path.join(root, 'lib/search/answer.ts'), 'utf8')
  assert.match(answer, /if \(isOpenRouterConfigured\(\)\)\s*\{\s*return openrouterChatModel\(/)
  assert.match(answer, /process\.env\.OPENROUTER_WORKSPACE_ASK_MODEL/)
  assert.doesNotMatch(answer, /process\.env\.OPENAI_API_KEY/)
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

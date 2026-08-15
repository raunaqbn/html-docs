// Match Next.js's local-development behavior without requiring callers to
// manually export credentials. CI and production can still inject variables
// normally; existing values are not overwritten by loadEnvFile.
if (
  (!process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) &&
  typeof process.loadEnvFile === 'function'
) {
  try {
    process.loadEnvFile('.env.local')
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

if (!supabaseUrl || !anonKey) {
  console.error(
    'NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required.',
  )
  process.exit(2)
}

// These tables are intentionally server-only. The probe never logs row data;
// it reports only whether an anonymous request could see a row.
const serverOnlyTables = [
  'access_requests',
  'agent_api_keys',
  'ai_chat_edit_resolutions',
  'ai_chat_messages',
  'ai_usage_events',
  'billing_subscriptions',
  'chat_session_creations',
  'chat_session_messages',
  'chat_sessions',
  'document_chunks',
  'document_collaborators',
  'document_events',
  'document_share_links',
  'document_sources',
  'document_views',
  'enterprise_leads',
  'feedback',
  'folder_collaborators',
  'folders',
  'highlights',
  'integration_connections',
  'integration_webhook_events',
  'knowledge_chat_messages',
  'knowledge_chat_threads',
  'notifications',
  'oauth_authorization_codes',
  'oauth_clients',
  'oauth_grants',
  'oauth_tokens',
  'page_views',
  'rate_limits',
  'region_yjs_documents',
  'region_yjs_updates',
  'security_audit_events',
  'shared_documents',
  'shared_folders',
  'sites',
  'structured_document_projections',
  'structured_document_updates',
  'structured_editor_events',
  'structured_transaction_proposals',
  'transcription_segments',
  'transcription_sessions',
  'users',
  'video_edit_requests',
  'video_manual_overrides',
  'video_project_versions',
  'webhook_deliveries',
  'webhooks',
  'workspace_ask_queries',
  'workspace_audit_events',
  'workspace_domains',
  'workspace_index_jobs',
  'workspace_members',
  'workspaces',
]

const headers = {
  apikey: anonKey,
  authorization: `Bearer ${anonKey}`,
}

const failures = []
for (const table of serverOnlyTables) {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/${encodeURIComponent(table)}?select=*&limit=1`,
    { headers },
  )

  // Permission errors and an empty RLS result are both fail-closed outcomes.
  if (!response.ok) continue

  const rows = await response.json()
  if (Array.isArray(rows) && rows.length > 0) failures.push(table)
}

if (failures.length > 0) {
  console.error(
    `Anonymous row access is still possible on: ${failures.join(', ')}`,
  )
  process.exit(1)
}

console.log(
  `Anonymous read probe passed for ${serverOnlyTables.length} server-only tables.`,
)

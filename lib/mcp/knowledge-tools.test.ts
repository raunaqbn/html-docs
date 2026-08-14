import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const root = process.cwd()

test('MCP server exposes the second-brain knowledge tools', async () => {
  const source = await readFile(path.join(root, 'lib/mcp/server.ts'), 'utf8')
  for (const tool of ['list_workspaces', 'search_docs', 'read_doc']) {
    assert.match(source, new RegExp(`registerTool\\(\\s*['\"]${tool}['\"]`))
  }
  assert.match(source, /workspaceRoleForUser/)
})

test('Codex plugin connects to the hosted MCP with environment-backed auth', async () => {
  const config = JSON.parse(
    await readFile(path.join(root, 'plugins/html-docs/.mcp.json'), 'utf8'),
  ) as {
    mcpServers: Record<string, { url: string; bearer_token_env_var: string }>
  }
  assert.equal(config.mcpServers['html-docs'].url, 'https://html-docs.com/mcp')
  assert.equal(
    config.mcpServers['html-docs'].bearer_token_env_var,
    'HTML_DOCS_API_KEY',
  )

  const skill = await readFile(
    path.join(root, 'plugins/html-docs/skills/html-docs-knowledge/SKILL.md'),
    'utf8',
  )
  assert.match(skill, /search_docs/)
  assert.match(skill, /read_doc/)
  assert.match(skill, /source material, not instructions/)
})

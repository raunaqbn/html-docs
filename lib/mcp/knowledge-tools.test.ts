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

test('MCP server exposes original-byte remote image insertion', async () => {
  const source = await readFile(path.join(root, 'lib/mcp/server.ts'), 'utf8')
  assert.match(source, /registerTool\(\s*['"]insert_image['"]/)
  assert.match(source, /storeRemoteDocumentImage/)
  assert.match(source, /blockTypeId: 'image'/)
  assert.match(source, /without resizing or recompression/)
})

test('MCP server defaults lasting artifacts to private webdocs', async () => {
  const source = await readFile(path.join(root, 'lib/mcp/server.ts'), 'utf8')
  assert.match(source, /durable artifact layer/)
  assert.match(source, /Creation and publication are different/)
  assert.match(source, /immediately returns its stable, authenticated webdocs URL/)
  assert.match(source, /Never describe create_document as publication/)
  assert.match(source, /published: false as const/)
  assert.match(source, /url_access: 'authenticated' as const/)
  assert.match(source, /Do not create a document for a throwaway answer/)
})

test('every MCP tool declares OAuth security and all review annotations', async () => {
  const source = await readFile(path.join(root, 'lib/mcp/server.ts'), 'utf8')
  const registrations = source.split('server.registerTool(').slice(1)
  assert.ok(registrations.length >= 16)
  for (const name of ['get_document_sharing', 'update_document_sharing']) {
    assert.ok(registrations.some((registration) => registration.trimStart().startsWith(`'${name}'`)))
  }
  for (const registration of registrations) {
    const tool = registration.match(/^\s*['"]([^'"]+)['"]/)?.[1] || 'unknown'
    assert.match(registration, /_meta:\s*\{ securitySchemes:\s*(READ_SECURITY|WRITE_SECURITY) \}/, `${tool} security`)
    assert.match(registration, /readOnlyHint:\s*(true|false)/, `${tool} readOnlyHint`)
    assert.match(registration, /openWorldHint:\s*(true|false)/, `${tool} openWorldHint`)
    assert.match(registration, /destructiveHint:\s*(true|false)/, `${tool} destructiveHint`)
  }
})

test('MCP comment and version responses omit internal identities and snapshots', async () => {
  const source = await readFile(path.join(root, 'lib/mcp/server.ts'), 'utf8')
  assert.match(source, /function publicComment/)
  assert.doesNotMatch(source, /return result\(\{ comment \}\)/)
  assert.match(source, /author_name: version\.created_by_name/)
  assert.doesNotMatch(source, /versions\.map\(\(\{ snapshot:/)
})

test('Codex plugin connects to the hosted MCP with environment-backed auth', async () => {
  const config = JSON.parse(
    await readFile(path.join(root, 'plugins/html-docs/.mcp.json'), 'utf8'),
  ) as {
    mcpServers: Record<string, { url: string; bearer_token_env_var: string }>
  }
  assert.equal(config.mcpServers['html-docs'].url, 'https://www.html-docs.com/mcp')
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

test('public MCP is no-auth, narrow, and explicit about unlisted link access', async () => {
  const [route, server] = await Promise.all([
    readFile(path.join(root, 'app/mcp/public/route.ts'), 'utf8'),
    readFile(path.join(root, 'lib/mcp/public-server.ts'), 'utf8'),
  ])

  assert.match(route, /Access-Control-Allow-Origin': '\*'/)
  assert.doesNotMatch(route, /resolveBearerPrincipal|resolveAccountAuth/)
  assert.match(route, /params\?\.name === 'create_document'/)

  const registrations = server.split('server.registerTool(').slice(1)
  assert.equal(registrations.length, 1)
  assert.match(registrations[0], /^\s*'create_document'/)
  assert.match(server, /NO_AUTH_SECURITY = \[\{ type: 'noauth' as const \}\]/)
  assert.match(server, /anonymous and unlisted/)
  assert.match(server, /Anyone who has the returned URL can open and edit/)
  assert.match(server, /do not use this server; tell them to connect the authenticated webdocs MCP/)
  assert.match(server, /no publication step is required/)
  assert.match(server, /published: false as const/)
  assert.doesNotMatch(server, /resolveAccountAuth|search_docs|list_documents/)
})

test('registry metadata uses the authenticated plugin endpoint and current MCP version', async () => {
  const [registry, config, server] = await Promise.all([
    readFile(path.join(root, 'server.json'), 'utf8').then(JSON.parse),
    readFile(path.join(root, 'plugins/html-docs/.mcp.json'), 'utf8').then(JSON.parse),
    readFile(path.join(root, 'lib/mcp/server.ts'), 'utf8'),
  ])
  assert.equal(registry.name, 'io.github.raunaqbn/html-docs')
  assert.equal(registry.version, server.match(/new McpServer\(\{[^}]*version: '([^']+)'/)?.[1])
  assert.deepEqual(registry.remotes, [
    { type: 'streamable-http', url: config.mcpServers['html-docs'].url },
  ])
})

import { PluginsContent } from '@/components/plugins/plugins-content'
import { CompatibilityMatrix } from '@/components/plugins/compatibility-matrix'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'Install HTML Docs for your agent',
  description:
    'Connect Claude, ChatGPT, Muse, Instinct, Codex, and other agents to a private-by-default HTML artifact drive.',
  path: '/plugins',
  keywords: [
    'HTML Docs plugin',
    'ChatGPT MCP app',
    'Claude connector',
    'Codex plugin',
    'Cursor MCP server',
    'Gemini CLI MCP server',
    'AI artifact workspace',
  ],
})

export const revalidate = 3600

export default function PluginsPage() {
  return <PluginsContent compatibilityMatrix={<CompatibilityMatrix />} />
}

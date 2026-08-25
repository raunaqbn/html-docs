import { PluginsContent } from '@/components/plugins/plugins-content'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'AI Agent Compatibility Matrix: ChatGPT, Claude, Codex, Cursor & Gemini',
  description:
    'Compare verified HTML Docs setup paths for Claude, ChatGPT, Codex, Cursor, Gemini CLI, and other Streamable HTTP MCP clients.',
  path: '/plugins',
  keywords: [
    'HTML Docs plugin',
    'ChatGPT MCP app',
    'Claude connector',
    'Codex plugin',
    'Cursor MCP server',
    'Gemini CLI MCP server',
    'AI agent compatibility matrix',
    'AI artifact workspace',
  ],
})

export const revalidate = 3600

export default function PluginsPage() {
  return <PluginsContent />
}

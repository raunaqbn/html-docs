import { PluginsContent } from '@/components/plugins/plugins-content'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'Plugins for ChatGPT, Claude, Codex, and MCP',
  description:
    'Connect HTML Docs to Claude, ChatGPT, Codex, Claude Code, and other MCP clients so your AI can search company knowledge and publish collaborative artifacts.',
  path: '/plugins',
  keywords: [
    'HTML Docs plugin',
    'ChatGPT MCP app',
    'Claude connector',
    'Codex plugin',
    'AI artifact workspace',
  ],
})

export const revalidate = 3600

export default function PluginsPage() {
  return <PluginsContent />
}

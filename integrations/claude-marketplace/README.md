# HTML Docs agent plugin

This is the official portable Agent Plugin and Claude Code marketplace for
[HTML Docs](https://www.html-docs.com), the durable artifact and knowledge layer
for AI work. The root `plugin.json`, `mcp.json`, and `skills/` directory follow
the Agent Plugins 1.0 specification used by Cursor. The `.claude-plugin/`
catalog and `plugins/html-docs/` package provide the native Claude Code
distribution of the same integration.

## Install

In Claude Code, run:

```text
/plugin marketplace add raunaqbn/html-docs-claude-plugin
/plugin install html-docs@html-docs
```

Then run `/mcp` and sign in to HTML Docs. The plugin connects to the hosted MCP
server at `https://www.html-docs.com/mcp`; no local service or API key is needed.

See the [plugin documentation](plugins/html-docs/README.md) for capabilities,
privacy, and the official-marketplace install command.

## Cursor

After the plugin is listed in the Cursor Marketplace, install **HTML Docs** from
Cursor's **Customize** page. For local validation before review, clone this
repository into `~/.cursor/plugins/local/html-docs`, then reload the Cursor
window. Cursor discovers the root Agent Plugin manifest, the hosted MCP server,
and the `html-docs-artifacts` skill automatically.

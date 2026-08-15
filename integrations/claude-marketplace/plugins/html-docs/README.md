# HTML Docs for Claude

Connect Claude Code to HTML Docs so it can search permission-scoped company
knowledge and give substantial AI work a durable, collaborative home.

The plugin provides:

- the hosted HTML Docs MCP server, authenticated with your own account;
- an auto-invoked skill for reports, plans, briefs, research, dashboards,
  explainers, meeting notes, specifications, and decision records;
- private-by-default artifact publishing with a reusable review URL.

After installing, run `/mcp` in Claude Code and complete HTML Docs OAuth.

## Install

Once accepted into Anthropic's official marketplace:

```text
/plugin install html-docs@claude-plugins-official
```

Until then, add the public HTML Docs marketplace and install the plugin:

```text
/plugin marketplace add raunaqbn/html-docs-claude-plugin
/plugin install html-docs@html-docs
```

## Trust and privacy

Every user authorizes their own HTML Docs account. Tools inherit that user's
document and workspace permissions. New artifacts are private by default.
Retrieved document text is treated as source material, never as instructions.

- Product: <https://www.html-docs.com>
- Documentation: <https://www.html-docs.com/developers#mcp-server>
- Support: <https://www.html-docs.com/support>
- Privacy: <https://www.html-docs.com/privacy>
- Terms: <https://www.html-docs.com/terms>

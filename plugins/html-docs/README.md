# HTML Docs plugin

This plugin connects ChatGPT and Codex to the production HTML Docs MCP endpoint.
The public plugin uses HTML Docs OAuth. The local `.mcp.json` supports an agent
API key so maintainers can test the same tools from Codex before submission.

## Authentication

1. Create an agent API key in HTML Docs under **Settings → Agent API keys**.
2. Set `HTML_DOCS_API_KEY` in the environment that starts Codex.
3. Install or load the plugin, then start a new conversation.

The MCP server uses the key owner's document and workspace permissions. Search
results never cross workspace membership boundaries.

## Knowledge tools

- `list_workspaces` discovers searchable team workspaces.
- `search_docs` searches personal documents or one team workspace.
- `read_doc` reads the live semantic state of a selected document.

The existing document creation, comment, region-edit, and version tools remain
available for explicit write workflows.

## Public URLs

- MCP: <https://www.html-docs.com/mcp>
- Setup: <https://www.html-docs.com/developers#mcp-server>
- Support: <https://www.html-docs.com/support>
- Privacy: <https://www.html-docs.com/privacy>
- Terms: <https://www.html-docs.com/terms>

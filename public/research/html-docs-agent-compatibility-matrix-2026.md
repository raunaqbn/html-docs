# HTML Docs Agent Compatibility Matrix 2026

Version 2.2 · Updated 2026-10-23 · Raunaq Naidu, HTML Docs

Canonical edition: [www.html-docs.com/plugins#compatibility-matrix](https://www.html-docs.com/plugins#compatibility-matrix)

This source-linked matrix compares the shortest verified route for connecting HTML Docs to major AI clients. “Direct setup” and “installer supported” mean HTML Docs provides a purpose-built setup path. “Protocol compatible” means the client’s official documentation supports the transport and authentication pattern; it does not mean the vendor endorses HTML Docs.

Plan availability, organization policy, and confirmation behavior remain controlled by each client vendor.

## Compatibility matrix

| Client | Recommended path | Connection | Authentication | Support | Primary evidence | Verified |
|---|---|---|---|---|---|---|
| Claude | Hosted custom connector | `https://www.html-docs.com/mcp` | Browser OAuth | Direct setup | [Anthropic custom connector documentation](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) | 2026-10-09 |
| Claude Code | Claude plugin or hosted MCP | `claude plugin marketplace add raunaqbn/html-docs-claude-plugin && claude plugin install html-docs@html-docs` | Browser OAuth | Direct setup | [HTML Docs Claude plugin](https://github.com/raunaqbn/html-docs-claude-plugin) | 2026-10-09 |
| ChatGPT | Custom MCP app on web | `https://www.html-docs.com/mcp` | Browser OAuth | Plan dependent | [OpenAI custom MCP app documentation](https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt) | 2026-10-09 |
| Codex | HTML Docs installer | `npx @html-docs/cli install` | HTML Docs account | Installer supported | [HTML Docs setup page](https://www.html-docs.com/create) | 2026-10-09 |
| Meta Muse | Custom API connector | `https://www.html-docs.com/connectors/muse/connector.md` | Dedicated API key in Muse secure credentials | Custom connector | [Muse Connector Platform documentation](https://muse.ai/platform/docs) | 2026-10-09 |
| Cursor | HTML Docs installer | `npx @html-docs/cli install` | HTML Docs account | Installer supported | [HTML Docs setup page](https://www.html-docs.com/create) | 2026-10-09 |
| Windsurf | HTML Docs installer | `npx @html-docs/cli install` | HTML Docs account | Installer supported | [HTML Docs setup page](https://www.html-docs.com/create) | 2026-10-09 |
| Cline | HTML Docs installer | `npx @html-docs/cli install` | HTML Docs account | Installer supported | [HTML Docs setup page](https://www.html-docs.com/create) | 2026-10-09 |
| Gemini CLI | Manual `settings.json` entry | `"httpUrl": "https://www.html-docs.com/mcp"` | Browser OAuth | Protocol compatible | [Gemini CLI MCP documentation](https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md) | 2026-10-09 |
| GitHub Copilot (VS Code) | Remote MCP server in `mcp.json` | `"url": "https://www.html-docs.com/mcp"` | Browser OAuth | Protocol compatible | [GitHub Copilot MCP documentation](https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp-in-your-ide/extend-copilot-chat-with-mcp?tool=vscode) | 2026-10-09 |
| Devin Desktop (legacy Cascade) | Remote HTTP in `mcp_config.json` | `"serverUrl": "https://www.html-docs.com/mcp"` | Browser OAuth | Protocol compatible | [Devin Desktop MCP documentation](https://docs.devin.ai/desktop/cascade/mcp) | 2026-10-09 |
| Other MCP clients | Manual remote-server setup | `https://www.html-docs.com/mcp` | Client dependent | Protocol compatible | [MCP Streamable HTTP specification](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) | 2026-10-09 |

## Important caveats

- Claude documents remote custom connectors for Free, Pro, Max, Team, and Enterprise plans. Free accounts are limited to one custom connector, while organization policy controls Team and Enterprise setup.
- ChatGPT full MCP, including write actions, is documented for Business and Enterprise/Edu on the web. Pro custom apps are limited to read and fetch in developer mode; workspace role and policy control creation and publication.
- Meta Muse uses a user-built custom API connector, not a built-in HTML Docs directory listing. Store the dedicated API key in Muse secure credentials.
- GitHub Copilot requires VS Code 1.99 or later and an enabled MCP policy on managed plans. Copilot cloud agent is excluded because it does not support OAuth-authenticated remote MCP servers.
- The Devin configuration applies to legacy Cascade, not the default Devin Local Agent.
- Generic MCP clients need Streamable HTTP plus MCP OAuth support for the hosted, account-scoped connection.

## Skill plus MCP reference pattern

HTML Docs separates production judgment from system integration:

- The [HTML Docs skill](https://github.com/raunaqbn/html-docs-skill/tree/main/html-docs) defines source capture, evidence tracking, responsive document design, accessibility checks, review gates, and explicit publication approval. Install it with `npx skills add raunaqbn/html-docs-skill --skill html-docs -g`.
- The [HTML Docs MCP server](https://www.html-docs.com/developers#mcp-server) exposes typed tools to create documents, read and update regions, manage inline comments, and work with document versions. Its hosted endpoint is `https://www.html-docs.com/mcp`.

Example prompt:

> Use the HTML Docs skill to turn this repository into a source-grounded onboarding guide. Keep the page private while you create it through the HTML Docs MCP, then return the review URL and wait for comments before publishing anything publicly.

## Methodology

Product installation paths were verified against the HTML Docs website and public installer behavior. Protocol-compatible paths were checked against the named client’s official MCP documentation. Every row includes its primary source and verification date so claims can be audited independently. Version 2.2 adds a draft 2020-12 JSON Schema that validates the release metadata, citation and distribution URLs, composition pattern, source list, support levels, row evidence URLs, and verification dates without changing any compatibility claim.

Machine-readable downloads:

- [JSON](https://www.html-docs.com/research/html-docs-agent-compatibility-matrix-2026.json)
- [CSV](https://www.html-docs.com/research/html-docs-agent-compatibility-matrix-2026.csv)
- [JSON Schema](https://www.html-docs.com/research/html-docs-agent-compatibility-matrix-schema-2026.json)
- [BibTeX](https://www.html-docs.com/research/html-docs-agent-compatibility-matrix-2026.bib)
- [Citation File Format](https://www.html-docs.com/research/html-docs-agent-compatibility-matrix-2026.cff)

## Citation

Raunaq Naidu, “HTML Docs Agent Compatibility Matrix 2026,” version 2.2, HTML Docs, October 23, 2026. https://www.html-docs.com/plugins#compatibility-matrix

Markdown:

```markdown
[HTML Docs Agent Compatibility Matrix 2026](https://www.html-docs.com/plugins#compatibility-matrix) — Raunaq Naidu, HTML Docs, version 2.2, October 23, 2026.
```

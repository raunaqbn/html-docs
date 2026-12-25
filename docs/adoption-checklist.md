# Directory checklist for Raunaq

These steps are owner actions. Check release versions, public repository access, support contacts, and the current review requirements before submitting. Use an isolated test account with sample content. Keep customer links and credentials out of listings and screenshots.

## Anthropic plugin directory

- [ ] Review the [submission guide](https://code.claude.com/docs/en/plugins/publish#submit-to-anthropics-directory) and [pre-submission checklist](https://claude.com/docs/plugins/pre-submission-checklist). Confirm an eligible paid account and submission role.
- [ ] In [the Claude plugin repository](https://github.com/raunaqbn/html-docs-claude-plugin), review the plugin under `plugins/html-docs` and run `claude plugin validate ./plugins/html-docs --profile directory --strict` with a current Claude Code CLI. Test authentication, a private draft, authorized sharing and revision.
- [ ] Use [Manage directory submissions](https://claude.ai/directory/manage) and follow [Submit a plugin](https://claude.com/docs/plugins/submit#submit-a-plugin). Review which components load on each client. A connector listing has separate requirements.

## Cursor Marketplace

- [ ] Read the [plugin guide](https://cursor.com/docs/plugins) and confirm current license and manifest requirements. The [plugin repository](https://github.com/raunaqbn/html-docs-claude-plugin) has a root agent plugin manifest and a license. Review that package for Cursor compatibility before submission. This web app repository has no root license.
- [ ] Load the candidate plugin locally from `~/.cursor/plugins/local/html-docs`, reload the window, and confirm skills, MCP authentication and the review workflow. Remove local copies before testing a marketplace install.
- [ ] Submit the tested public Git repository through [Marketplace publish](https://cursor.com/marketplace/publish) and respond to review feedback.

## Official MCP Registry

- [ ] Follow the [remote-only quickstart](https://modelcontextprotocol.io/registry/quickstart#remote-only-servers). Check [existing versions](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.raunaqbn/html-docs) and confirm [server.json](../server.json) matches the authenticated server in [lib/mcp/server.ts](../lib/mcp/server.ts). Keep the repository URL public and accurate.
- [ ] Test OAuth and the tools at `https://www.html-docs.com/mcp` using the [connection guide](https://www.html-docs.com/plugins). The anonymous creation endpoint has a different permission model.
- [ ] Install the official `mcp-publisher` from the quickstart. From the repository root, run `mcp-publisher login github` as the namespace owner. After reviewing the exact metadata, run `mcp-publisher publish` once. Check the registry search above for the matching version and URL.

## skills.sh verification

- [ ] Confirm the [existing listing](https://skills.sh/raunaqbn/html-docs-skill/html-docs) matches [the source skill](https://github.com/raunaqbn/html-docs-skill/blob/main/html-docs/SKILL.md). Inspect its audit results and test `npx skills add https://github.com/raunaqbn/html-docs-skill --skill html-docs` in a disposable project.
- [ ] The [FAQ](https://skills.sh/docs/faq) describes automatic listing through installs. No separate verification form is documented there. Check [official listings](https://skills.sh/official) for current publisher requirements before claiming verification.

## GitHub and positioning

- [ ] Decide on webdocs versus HTML Docs, pricing and repository visibility. If making the app private, choose a public installation repository first and update public links and registry metadata.
- [ ] Edit GitHub About and add topics such as `mcp-server`, `html`, `document-review`, `claude-code` and `codex`. Upload a social preview in repository settings using a non-sensitive review example. Verify the README, demo, and install links signed out.

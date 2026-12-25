# webdocs

Draft HTML with your agent, collect inline comments from reviewers, and revise the same document behind one link.

[Try the demo without signing up](https://www.html-docs.com/create#demo) · [Examples and prompts](https://www.html-docs.com/showcase) · [Pricing](https://www.html-docs.com/pricing)

## Connect your agent

Run this in your project and follow the installer prompts for your agent.

```sh
npx @html-docs/cli install
```

For Claude Code, Codex, Cursor and other clients, see the [installation guide](https://www.html-docs.com/create#install). To work with account-owned documents, connect the [authenticated MCP server](https://www.html-docs.com/plugins) at `https://www.html-docs.com/mcp`.

## Run a review

1. **Draft privately.** Ask your connected agent to “Turn my notes into a private webdocs launch spec with editable sections for scope, rollout, and open questions.”
2. **Invite feedback.** Enable an unlisted link with editing off if your workspace permits it. Send it to your reviewer. They can select a passage and leave a comment without creating an account.
3. **Revise in place.** Ask your agent to “Read the comments and show me the proposed changes. After I approve, update those blocks in this same document and keep the link.” Check version history in the editor.

[Agent skill](https://github.com/raunaqbn/html-docs-skill) · [Claude plugin](https://github.com/raunaqbn/html-docs-claude-plugin) · [Codex plugin](plugins/html-docs/) · [Desktop source](apps/desktop/) · [Desktop releases](https://github.com/raunaqbn/html-docs-desktop-releases) · [Developer docs](https://www.html-docs.com/developers)

## Sharing and security

Treat an unlisted URL as a credential. Standard review links have no built-in expiry. Switch back to private to end general link access and check any collaborator grants separately. The anonymous public MCP creates unlisted, editable documents. Keep sensitive information out of that flow.

Review HTML before opening or publishing it. The block editor removes script tags and uses Shadow DOM for styling. Present embeds a same-origin page without an iframe sandbox. Published HTML can run JavaScript on the serving origin. Never embed secrets. See [security and abuse reporting](https://www.html-docs.com/security) and the [vulnerability reporting policy](SECURITY.md).

## Develop locally

The web app uses Next.js 16, React 19, TypeScript, Tailwind CSS, and Supabase. The editor lives in [packages/editor](packages/editor/). Use a current Node.js LTS and pnpm.

```sh
pnpm install --frozen-lockfile
cp -n .env.example .env.local
```

Configure a development Supabase project with the application schema and Auth. Set the Supabase URL and anonymous key in both the server and `NEXT_PUBLIC_` variables, plus the server-only service role key and `POSTGRES_URL`. Keep credentials out of version control. The SQL files in [scripts/sql](scripts/sql/) cover individual features and upgrades. Review them against your development database before applying any. For default region collaboration, enable [Supabase Realtime for editable regions](scripts/sql/editable_regions_realtime.sql). Liveblocks is optional.

```sh
pnpm dev
```

Open [localhost:3000](http://localhost:3000). To check changes, run the relevant suites and the production build with development environment variables. Type checking is separate from the build.

```sh
pnpm test:structured
pnpm test:integrations
pnpm test:knowledge
pnpm exec tsc --noEmit
pnpm lint
pnpm build
```

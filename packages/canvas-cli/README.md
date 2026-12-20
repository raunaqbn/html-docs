# @html-docs/canvas

**Session Canvas for Claude Code** — every session gets a live, shareable
html-doc that mirrors what the agent is doing, and lets anyone with the link
steer it.

```bash
cd your-repo
node /path/to/html-docs/packages/canvas-cli/bin/init.mjs init
```

The command above uses the CLI from this checkout. Published package versions
may use different defaults. This version installs hooks in your local
`.claude/settings.local.json`.
Once approved, they send prompts, replies, and tool activity to the configured
service. Only enable them for work you can share. Anyone with the session
link can read the conversation and send instructions. Treat the link as private.
If upgrading from a shared installation, remove the old Canvas entries from
`.claude/settings.json` before installing locally to avoid running hooks twice.

Then start a Claude Code session in that repo. You'll see:

```
◈ Session canvas live: https://html-docs.com/s/…
◈ Mission control:     https://html-docs.com/s/…
```

## What you get

- **Live canvas per session** — plan rail, tool-activity feed, working-diff
  meter, a Deliverable panel the agent renders plans/diagrams/findings into,
  and a Conversation panel mirroring both sides of the session.
- **Steer from the doc** — a composer (and Approve plan / Wrap up buttons)
  sends feedback that lands in the session within ~15 seconds mid-turn, or
  blocks the turn boundary. Anchored comments (select text → comment) work too.
- **Mission Control** — one dashboard doc with a card per session: status,
  current step, link to its canvas.

## How it works

Four dependency-free Node hooks in `.claude/hooks/` talk to the public
html-docs API (`POST /docs`, `PATCH /regions`, comments). Docs are unlisted,
authorized by a per-doc token stored in `.claude/canvas/state/` (gitignored).
No account required. Real-time updates ride html-docs' region sync — viewers
never refresh.

## Options

- `init --force` — overwrite previously installed files
- `CANVAS_DISABLED=1` — disable for a session
- `CANVAS_API_BASE=https://your-host` — point at a self-hosted html-docs

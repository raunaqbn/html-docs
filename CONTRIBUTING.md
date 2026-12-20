# Contributing to webdocs

Follow the [local setup](README.md#try-it-locally). Use pnpm from the root
and commit the lockfile with dependency changes. Use the version of the
Next.js documentation installed under `node_modules/next/dist/docs/`.

## Check your changes

| Command | Coverage |
| --- | --- |
| `pnpm test` | Node test runner across web, API, desktop, editor, video, and Canvas |
| `pnpm typecheck` | Root TypeScript project |
| `pnpm -r --if-present typecheck` | Individual workspace packages |
| `pnpm lint` | ESLint across the repository |
| `pnpm build` | Web production build, including type checking and prerendering |
| `pnpm --filter @html-docs/desktop build` | Desktop bundles without packaging or signing |

To iterate on one test, run a command such as
`node --import tsx --test lib/editor-undo.test.ts`. Keep test fixtures synthetic
and independent of external accounts. Put tests next to the behavior they cover.
Before submitting, run the relevant checks and report any failures, including
existing lint findings. Include reproduction steps and expected behavior for
fixes.

## Keep local data local

- Use your own development project and placeholder data. Do not commit
  environment files, signing credentials, transcripts, share URLs, customer
  exports, or campaign contact lists. Review the staged diff before pushing.
- Keep the service-role client server-only. Check authorization at the point
  of access and preserve row-level security policies when changing the schema.
- Report sensitive issues [privately](SECURITY.md). Keep live credentials
  out of reports and logs.

Send focused changes against `main`. CI runs on a read-only checkout without
deployment credentials. Deployment is managed separately by the hosting
provider. Use your own Git identity.

## Upgrading an existing checkout

Back up local documents and any outreach ledger before pulling cleanup changes.
This repository previously tracked desktop vault exports and campaign records.
Keep the optional [campaign ledger](marketing/backlinks/admin-dashboard-brief.md)
in private storage. Cloning this repository no longer installs Session Canvas.
Check existing local hooks separately if you previously installed them.

The old Vercel author-trigger workflow has been retired. For deployments from
`main`, configure the Vercel Git integration and grant project access directly
to the people who deploy.

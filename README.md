# webdocs

webdocs is a collaborative editor for HTML documents. Import a page, edit
individual regions, review comments, and publish or share the result. The
Next.js web app and Electron desktop app share a TypeScript editing engine.

## Try it locally

Use Node.js 24 and Corepack. The root package pins pnpm 11.20.0. From the
repository root, run

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm test
pnpm dev
```

Open [localhost:3000](http://localhost:3000). With no environment file, you
can preview the landing page, creation guide, and empty Artifacts gallery.
You can also run the tests and production build without service credentials.
Sign-in, document storage, and collaboration require Supabase.

For a local folder of documents, run `pnpm --filter @html-docs/desktop dev`
on a machine with a graphical display. Use a new folder with sample files
when trying it out.

## Connect the web editor

1. Start with a separate development Supabase project provisioned with the
   webdocs schema. The SQL in [scripts/sql](scripts/sql) contains incremental
   changes and assumes existing core tables such as `documents`, `users`,
   and `editable_regions`. A complete bootstrap for an empty database is
   still missing. Do not run all of the files in alphabetical order.
2. Copy [.env.example](.env.example) to `.env.local` and fill in the Supabase
   section. Use the same project URL and publishable or anon key for both
   client and server settings. Keep the service-role key and Postgres
   connection string server-side. Restart the dev server after edits.
3. Review [database hardening](scripts/sql/soc2_security_hardening.sql) and
   [verification](scripts/sql/verify_security_posture.sql) with your database
   administrator. Verify row-level security before using real data. The default
   realtime backend needs [the regions publication](scripts/sql/editable_regions_realtime.sql).
4. Set `NEXT_PUBLIC_APP_URL` and `NEXT_PUBLIC_SHARE_BASE_URL` to your own
   origin before a deployment build. Use HTTPS outside local development.
   Only set `NEXT_PUBLIC_DEMO_SHARE_CODE` for a read-only sample that anyone
   may view. Leaving it empty hides the demo links.

Liveblocks, billing, AI providers, and meeting connectors are optional for
local development. See the environment template and [OpenRouter guide](docs/openrouter-gateway.md)
before enabling provider-backed features. Review what a provider receives
before submitting private documents or recordings.

## Repository map

| Path | Purpose |
| --- | --- |
| [app](app), [components](components), [lib](lib) | Web routes, UI, server actions, and integrations |
| [packages/editor](packages/editor) | HTML parser, regions, structural mutations, and structured editing |
| [apps/desktop](apps/desktop) | Electron application and local document vault |
| [packages/html-video](packages/html-video) | Composition validation and local rendering |
| [packages/canvas-cli](packages/canvas-cli) | Optional hooks for sharing agent sessions |

Session Canvas is opt-in. Installing its hooks can send prompts, replies, and
tool activity to a hosted document. Anyone with the link can read and steer
the session. Review [the Canvas guide](packages/canvas-cli/README.md) first.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development checks and
[SECURITY.md](SECURITY.md) for private reporting.

## License

The original webdocs software and accompanying documentation are available
under the [MIT License](LICENSE). Third-party materials retain their own
terms. The license does not grant rights to third-party articles, datasets,
logos, fonts, or media. Check the source and permissions for example material
before redistributing it.

Git source archives exclude the standalone projects in `courses/` and
`videos/`, collected `source-materials/`, and internal design and planning
files. The web routes and rendering packages are included. A Git clone still
contains those examples and the repository history.

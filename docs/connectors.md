# HTML Docs connectors

HTML Docs exposes a first-party remote MCP server at:

```text
https://www.html-docs.com/mcp
```

It uses the MCP Streamable HTTP transport and OAuth 2.1. Each user signs into
HTML Docs in the browser. The server also accepts existing `hdk_` agent keys for
developer and automated testing, but no tool accepts a credential as input.

## Client setup

Claude desktop/web: Settings → Connectors → Add custom connector, paste the MCP
URL, and authenticate. Claude Code:

```bash
claude mcp add html-docs --transport http https://www.html-docs.com/mcp
```

ChatGPT: Settings → Apps & Connectors → Advanced settings → Create connector,
then paste the MCP URL and authenticate. Organization admins may need to enable
developer mode or approve the connector.

## Meeting imports

Granola can be connected at `/settings/integrations` with a personal or
enterprise API key. HTML Docs polls completed notes every five minutes and
imports summaries and transcripts. Granola’s Zapier trigger can alternatively
POST its fields to `/api/v1/meeting-imports` with an HTML Docs agent key.

Zoom is connected with OAuth at `/settings/integrations`. Configure its webhook
receiver as `/api/integrations/zoom/webhook` and subscribe to:

- `meeting.summary_completed`
- `meeting.summary_recovered`
- `recording.transcript_completed`
- `meeting.aic_transcript_completed`
- `app_deauthorized`

Every provider/external-ID pair maps to exactly one private document. Summary
and transcript events merge; retries with identical data do nothing; changed
data creates a recovery version before updating. Zoom deauthorization removes
the stored OAuth connection and imported Zoom source documents.

## Deployment configuration

1. Apply `scripts/sql/meeting_integrations.sql`.
2. Set `NEXT_PUBLIC_APP_URL`, `INTEGRATION_ENCRYPTION_KEY`, and the Zoom values
   documented in `.env.example`.
3. HTML Docs serves its own OAuth 2.1 authorization server and dynamic client
   registration endpoints; no Supabase dashboard OAuth toggle is required.
4. Add the Zoom callback URL
   `https://www.html-docs.com/api/integrations/zoom/callback`.
5. Protected-resource and authorization-server metadata live at
   `/.well-known/oauth-protected-resource` and
   `/.well-known/oauth-authorization-server`.

## Meta Muse

Muse uses a custom API/CLI connector. The guided setup is `/plugins#muse`, also
linked from the homepage and Settings → Integrations. Users create a dedicated
Muse API key at `/settings/api-keys`, copy the setup prompt, and store the key
through Muse's secure credential UI.

- Connector brief: `/connectors/muse/connector.md`
- Dependency-free Python connector: `/connectors/muse/html_docs.py`
- API: `https://www.html-docs.com/api/v1`
- Verification: `python3 html_docs.py list --limit 5`
- Designed onboarding: download `/connectors/muse/welcome.html` beside the
  connector, then run `python3 html_docs.py welcome`. Returns a document URL and
  an owner-only `?share=1` link to invite a friend; it does not change visibility.
- Connection status: the setup page and Settings read the signed-in user's
  active Muse key and last authenticated use, refresh during setup and on return,
  and distinguish waiting, connected, signed-out, and unavailable status. A
  click or a newly created key never counts as a confirmed connection.
- Auth regression: `node --conditions=react-server --import tsx --test integrations/muse/auth.test.ts`
- Tests: `python3 -m unittest discover -s integrations/muse -p 'test_*.py'`

The connector requires authentication, attributes actions to Muse, refuses
redirects, and never automatically retries writes. It supports list/search,
read/create, block reads/edits, and comments. Keys have account-level access and
can be revoked in settings. It does not require a database migration or new
server secrets. Deploy the public files and UI together before using the prompt.

Meta documents custom API/CLI connectors in its
[launch architecture](https://research.meta.ai/blog/security-and-safety-for-ai-agents-our-approach-with-muse).
This is not a built-in Muse catalog listing. End-to-end verification requires a
Muse account with custom connectors and secure credential binding; local tests
validate the HTTP contract, not Muse's host-specific credential UI.

### Muse document handoff contract

Create and read return the document editor as both `url` and `editUrl`. Owned
REST documents use `/documents/{id}`; anonymous API/MCP documents keep their
actual share code or token without `present=1`. Updating a published slug also
returns the editor first and labels the published view separately as `siteUrl`.
The connector normalizes older create/read responses and offers `link ID` to
recover an existing document URL with an authenticated read. Do not infer a
short share code from an ID or promise collaborator access from a URL alone.

The Muse brief requires one HTML Doc for the designed artifact, edits, and
comments, with invitation success reported separately. It forbids silently
substituting a Google Doc and distinguishes comments addressed to another agent
from actually invoking or notifying that agent. Existing Muse installations
must refresh the connector script and brief to pick up these instructions.

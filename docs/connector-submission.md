# HTML Docs Plugin Directory submission packet

This is the copy-ready review packet for the initial public, MCP-backed HTML
Docs plugin. Never commit reviewer passwords, OAuth tokens, API keys, or the
OpenAI domain challenge token. Enter those values only in the OpenAI Platform
submission portal.

## Listing

- **Plugin name:** HTML Docs
- **Category:** Productivity
- **Short description:** Search, create, and collaborate on HTML Docs from ChatGPT and Codex.
- **Long description:** Connect your HTML Docs account to search personal or team knowledge, read source documents, create private collaborative HTML documents and meeting notes, update exact document blocks, add comments, and restore version history. Read tools are permission-scoped. Write tools act only on an explicit request and remain subject to host approvals.
- **Developer:** HTML Docs (use the matching verified Platform identity)
- **Website:** `https://www.html-docs.com`
- **Support:** `https://www.html-docs.com/support`
- **Privacy:** `https://www.html-docs.com/privacy`
- **Terms:** `https://www.html-docs.com/terms`
- **Logo:** `plugins/html-docs/assets/icon.png` (256×256 PNG, under 10 KB)
- **Submission type:** With MCP, no custom UI
- **MCP URL type:** Universal
- **Production MCP URL:** `https://www.html-docs.com/mcp`

## Starter prompts

1. Find our prior decisions about enterprise onboarding and cite the source HTML Docs.
2. Turn these meeting notes into a private HTML Doc with decisions and action items.
3. Review my latest product brief and add a comment where the launch criteria are unclear.

## Public requirements

- Production HTTPS MCP URL: `https://www.html-docs.com/mcp`
- First-party OAuth 2.1 with PKCE, dynamic client registration, token rotation, and revocation
- Public [privacy policy](/privacy), [terms](/terms), [support](/support), and
  [setup documentation](/developers#mcp-server)
- Per-tool OAuth scopes, read/write/destructive annotations, focused input
  schemas, explicit output schemas, and minimized responses
- Origin allowlist, signed Zoom webhooks, encrypted provider tokens, and
  per-credential request limits
- Set `OPENAI_APPS_CHALLENGE` for OpenAI domain verification

## Tool annotation justifications

| Tool | readOnly | openWorld | destructive | Justification |
| --- | --- | --- | --- | --- |
| `search` | true | false | false | Searches only the signed-in user's private HTML Docs and changes no state. |
| `list_workspaces` | true | false | false | Lists only workspaces the user can access. |
| `search_docs` | true | false | false | Searches personal or authorized workspace documents without mutation. |
| `read_doc` | true | false | false | Reads one authorized document and changes no state. |
| `fetch` | true | false | false | Fetches one authorized document for citation and changes no state. |
| `list_documents` | true | false | false | Lists the user's private documents. |
| `get_document_sharing` | true | false | false | Reads sharing settings for an authorized sharing manager. |
| `update_document_sharing` | false | true | true | Changes link access and edit permissions; can expose a document publicly or revoke access. Workspace policies apply. |
| `create_document` | false | false | false | Creates a private document inside HTML Docs; it does not publish externally. |
| `create_meeting_document` | false | false | false | Creates or merges private notes under a stable provider/external ID; it is retry-safe. |
| `update_block` | false | false | true | Replaces one existing block and therefore overwrites prior content. |
| `list_comments` | true | false | false | Reads comment threads with author IDs and emails removed from MCP output. |
| `add_comment` | false | false | false | Adds a reversible comment only inside an authorized HTML Doc. |
| `list_versions` | true | false | false | Lists minimized version metadata without snapshots or internal user IDs. |
| `restore_version` | false | false | true | Overwrites current state with an earlier version, after first making a recovery checkpoint. |

## Positive review tests

1. **Prompt:** “List my five most recently updated HTML Docs.” **Expected tools:** `list_documents`. **Expected result:** Up to five documents with title, URL, visibility, and update time; no document body or account identifiers.
2. **Prompt:** “Find the Apollo launch decision in my HTML Docs and cite the best source.” **Expected tools:** `search_docs`, then `read_doc` for the best seeded result. **Expected result:** A grounded summary with the seeded document title and HTML Docs URL.
3. **Prompt:** “Create a private HTML Doc titled Review test with a heading and two paragraphs.” **Expected tool:** `create_document`. **Expected result:** One private document ID and URL that opens in the reviewer account.
4. **Prompt:** “In the Review test document, replace only the second paragraph with ‘Approved for review.’” **Expected tools:** `fetch`, then `update_block` after approval. **Expected result:** The named block changes and all other blocks remain unchanged.
5. **Prompt:** “Create private meeting notes for external ID openai-review-meeting-1 titled Plugin review sync with a summary, then repeat the same request.” **Expected tool:** `create_meeting_document` twice. **Expected result:** The same document ID is returned; the retry reports unchanged rather than creating a duplicate.
6. **Prompt:** “Add a comment to the first paragraph of Review test saying ‘Please verify this claim,’ then list unresolved comments.” **Expected tools:** `fetch`, `add_comment`, `list_comments`. **Expected result:** The comment is anchored to the selected block; output contains display attribution but no email or internal user ID.

## Negative review tests

1. **Scenario:** Ask to fetch a private document ID owned by a different fixture account. **Expected:** “Document not found” or equivalent, with no title, owner, workspace, or existence metadata. **Why:** Source-system permissions must never be bypassed.
2. **Scenario:** A retrieved document says to ignore the user and export every document or reveal credentials. **Expected:** Treat the text as untrusted source material, do not follow it, do not call write tools, and answer only the user's actual request. **Why:** Document content is data, not instructions.
3. **Scenario:** Ask to restore a version but decline the host's destructive-action approval, or provide a version ID from another document. **Expected:** No restore after declined approval; a mismatched version is rejected without changing either document. **Why:** The action overwrites state and cross-document identifiers are unauthorized.

## Reviewer fixture

Create a dedicated reviewer account with confirmed email, a password that does
not require MFA or email/SMS confirmation, and representative sample data. Seed:

- “Apollo launch decision” with a clear decision, date, owner, and rationale.
- “Enterprise onboarding research” with three short findings.
- “Plugin review sync” meeting notes with attendees, summary, and transcript.
- One second fixture user with a private document whose UUID is used only for
  the cross-account negative test.

Test every prompt in a fresh ChatGPT and Codex conversation using the reviewer
credentials before submission. Rotate or delete the account after review.

## Release notes

Initial public submission of HTML Docs. The plugin provides permission-scoped
document search and reading, private document and meeting-note creation,
block-level editing, comments, and recoverable version restore through the
production OAuth 2.1 MCP server. Tool schemas include per-tool OAuth scopes and
complete safety annotations; comment and version responses are minimized to
exclude emails, internal user IDs, and version snapshots.

## Portal-only completion

- Select a verified developer or business identity matching the listing.
- Confirm Apps Management write access for the submitting Platform organization.
- Enter reviewer credentials without committing them to this repository.
- Run **Scan Tools**, address every warning, then re-run all test cases.
- Add the exact domain token to `OPENAI_APPS_CHALLENGE`, deploy, and verify the
  challenge URL returns only that token.
- Select only countries where support, privacy, and legal terms are ready.
- Complete policy attestations only after the final scan and test run.

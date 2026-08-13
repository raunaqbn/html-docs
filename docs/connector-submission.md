# Connector submission checklist

## Public requirements

- Production HTTPS MCP URL: `https://www.html-docs.com/mcp`
- First-party OAuth 2.1 with PKCE, dynamic client registration, token rotation, and revocation
- Public [privacy policy](/privacy), [terms](/terms), [support](/support), and
  [setup documentation](/developers#mcp-server)
- Read/write/destructive tool annotations and focused tool schemas
- Origin allowlist, signed Zoom webhooks, encrypted provider tokens, and
  per-credential request limits
- Set `OPENAI_APPS_CHALLENGE` for OpenAI domain verification

## Positive review tests

1. Search “quarterly planning,” fetch the best result, and cite its HTML Docs URL.
2. Create a private document from a short complete HTML page; verify the URL opens.
3. Fetch that document, update exactly one returned region, and verify other blocks remain unchanged.
4. Add a region comment and list comments; verify user attribution and anchor.
5. Import the same meeting twice, then add its transcript; verify one document exists and the second content change created a recovery version.

## Negative review tests

1. Fetch another user’s private document ID; expect “not found” without leaking metadata.
2. Call `/mcp` without a bearer token or from an unknown browser Origin; expect 401 with protected-resource metadata or 403 respectively.
3. Restore a version without client confirmation, or pass a version from another document; the client should prompt for destructive use and the server should reject a mismatched version.

## Submission assets still supplied in vendor consoles

- Product name and concise description
- Square logo and screenshots
- Reviewer test account with representative documents
- Support contact and incident escalation contact
- OpenAI domain verification token
- Claude directory listing form and OpenAI connector review form

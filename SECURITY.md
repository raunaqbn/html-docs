# Security policy

## Reporting a vulnerability

Email [support@html-docs.com](mailto:support@html-docs.com) with the subject
“Security report” instead of opening a public issue. Include the affected
version or commit, route or component, expected behavior, and impact. Use
synthetic examples. Omit credentials, private document links, customer data,
and unredacted logs.

Until a dedicated security mailbox and disclosure policy are published, project
owners must maintain an internal, monitored security contact and acknowledge
reports within one business day.

## Supported version

Only the production branch (`main`) is supported with security updates.

## Secrets

- Only blank or placeholder environment templates belong in Git. Keep database
  URLs, service-role keys, OAuth credentials, signing secrets, and encryption
  keys in local environment files or the deployment secret store.
- Next.js embeds `NEXT_PUBLIC_*` values in browser assets at build time.
  Use a publishable or legacy anon key for `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- Keep real documents, unlisted share links, outreach records, and session
  transcripts out of test fixtures, issues, and screenshots.
- The Supabase service-role client is server-only and must be used only after an
  explicit authorization decision.
- Browser and edge code must use the publishable/anonymous key and RLS.
- Revoke or rotate exposed credentials immediately. Removing a file from the
  current tree leaves earlier copies in Git history, forks, and caches.

## Production changes

Security-sensitive database changes require review, a recorded deployment, the
checks in `scripts/sql/verify_security_posture.sql`, and the anonymous probe:

```bash
pnpm security:verify
```

See `docs/security/soc2-readiness.md` for control ownership and evidence.

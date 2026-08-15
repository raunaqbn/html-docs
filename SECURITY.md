# Security policy

## Reporting a vulnerability

Do not open a public issue for a suspected vulnerability. Send a private report
to the security contact configured for the production organization. Include the
affected route or component, impact, reproduction steps, and whether any real
customer data may have been accessed.

Until a dedicated security mailbox and disclosure policy are published, project
owners must maintain an internal, monitored security contact and acknowledge
reports within one business day.

## Supported version

Only the production branch (`main`) is supported with security updates.

## Secrets

- Never commit `.env*`, database URLs, service-role keys, OAuth credentials,
  signing secrets, or encryption keys.
- The Supabase service-role client is server-only and must be used only after an
  explicit authorization decision.
- Browser and edge code must use the publishable/anonymous key and RLS.
- Rotate a credential immediately if it is logged, committed, or readable by an
  unintended database role.

## Production changes

Security-sensitive database changes require review, a recorded deployment, the
checks in `scripts/sql/verify_security_posture.sql`, and the anonymous probe:

```bash
pnpm security:verify
```

See `docs/security/soc2-readiness.md` for control ownership and evidence.

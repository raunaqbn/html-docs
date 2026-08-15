# SOC 2 readiness and security baseline

Last reviewed: 2026-08-15

## Status and scope

This repository now contains a strong application and Supabase security
baseline, but it does **not** make HTML Docs SOC 2 certified. A SOC 2 report is
issued by an independent CPA after evaluating the system description, control
design, and (for Type II) evidence that controls operated over the review
period. The current technical work is one part of that program.

The scoped production system includes:

- the Next.js/Vercel application and deployment pipeline;
- Supabase Auth, Postgres, Realtime, Storage, and database administration;
- Liveblocks when that collaboration backend is enabled;
- Stripe, email, AI providers, meeting integrations, and other subprocessors;
- administrator workstations and source-control accounts;
- incident response, support, change management, and employee/contractor access.

Supabase documents this as a shared-responsibility model: customers remain
responsible for account access, data, schema design, and application security.
See the [Supabase shared responsibility model](https://supabase.com/docs/guides/deployment/shared-responsibility-model).

## Implemented technical controls

| Area | Implementation | Evidence |
| --- | --- | --- |
| Database authorization | RLS is enabled on every `public` table. Only document collaboration, self-profile, notifications, and personal shared-index operations have browser policies; all other tables are server-only. | `scripts/sql/soc2_security_hardening.sql`, `scripts/sql/verify_security_posture.sql` |
| Least privilege | New tables default to no `anon`/`authenticated` privileges. Public schema creation is revoked. Security-definer functions are non-public unless allowlisted. | Hardening migration and policy inventory |
| Service credentials | The service-role client is marked server-only. Edge custom-domain resolution uses a narrow RPC and the publishable key. | `lib/supabase/admin.ts`, `proxy.ts` |
| Secret storage | Agent keys and OAuth tokens are hashed. Integration and new webhook credentials use AES-256-GCM application-layer encryption. Legacy exposed webhook secrets are revoked by the migration. | `lib/agent-keys.ts`, `lib/integrations/crypto.ts`, `lib/webhooks-ops.ts` |
| Auditability | Privileged key, membership, sharing, OAuth, billing, integration, and webhook mutations produce append-only metadata events without copying secret values. | `security_audit_events` and audit triggers |
| Storage | Anonymous object metadata/listing is removed. Known public image URLs still work; uploads are authenticated, size-limited, and restricted to raster formats. | `scripts/sql/doc_images_bucket.sql`, `lib/actions/images.ts` |
| Server actions | Exported comment/highlight actions re-authorize document access before using the service-role client. | `lib/access/server-action-document-access.ts` |
| Web security | HSTS, same-origin framing, MIME sniffing protection, referrer policy, a permissions policy, and restrictive base/form/object CSP directives are set globally. | `next.config.mjs` |
| Verification | A read-only SQL posture report and anonymous Data API probe detect regressions. | `pnpm security:verify` |

Supabase states that RLS should be enabled for tables in exposed schemas and
that service-role keys bypass RLS and must remain backend-only. See
[Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
and [Securing your data](https://supabase.com/docs/guides/database/secure-data).

## Control matrix and remaining owners

| Trust Services area | Required operating control | Owner | Status |
| --- | --- | --- | --- |
| CC1–CC2 Governance/communication | Approve security policies; train personnel annually; publish reporting channels. | Executive/security | Required |
| CC3 Risk assessment | Maintain an annual risk register plus reviews for major architecture/vendor changes. | Security/engineering | Required |
| CC4 Monitoring | Quarterly control self-assessment; collect evidence and remediate exceptions. | Security | Required |
| CC5 Control activities | Document control owners, frequency, evidence, and exception handling. | Security | Required |
| CC6 Logical access | Enforce MFA, least privilege, joiner/mover/leaver workflow, quarterly production access review, and annual service-key rotation. | IT/security | Partially implemented |
| CC7 Operations | Centralize security/application logs, alert on auth/admin anomalies, maintain incident response, and run annual tabletop exercises. | Engineering/security | Partially implemented |
| CC8 Change management | Require reviewed pull requests, passing checks, migration review, deployment logs, and emergency-change retrospectives. | Engineering | Partially implemented |
| CC9 Vendor risk | Inventory subprocessors, review SOC reports/DPAs annually, and track critical vendor incidents. | Legal/security | Required |
| A1 Availability | Define SLO, RTO, and RPO; enable PITR; test restoration at least annually; monitor uptime and jobs. | Engineering | Required |
| C1 Confidentiality | Classify data, define retention/deletion schedules, encrypt sensitive application secrets, and review sharing controls. | Security/legal | Partially implemented |
| P1–P8 Privacy (if scoped) | Publish privacy notice, document data lifecycle and data-subject request handling, and verify deletion. | Privacy/legal | Required |

The Trust Services Criteria cover security and may additionally cover
availability, processing integrity, confidentiality, and privacy. The official
[AICPA Trust Services resources](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-3)
should be used with the selected auditor to finalize scope.

## Production platform settings to complete

These settings are outside the repository and must be configured and captured
as evidence:

The 2026-08-15 production review found that Supabase organization MFA
enforcement is unavailable until the current owner enrolls a second factor;
database SSL enforcement, connection/disconnection logging, leaked-password
protection, and CAPTCHA are off; database networking is unrestricted; and PITR
is not enabled. These are tracked platform-control gaps, not controls completed
by this code change.

1. Require MFA for every Supabase organization member and protect linked GitHub
   identities with MFA. Supabase supports organization-level enforcement on
   eligible plans: [Enforce MFA](https://supabase.com/docs/guides/platform/mfa/org-mfa-enforcement).
2. Turn on Postgres SSL enforcement and restrict database/pooler networks to
   approved administrative or workload ranges where compatible.
3. Enable Point-in-Time Recovery with a retention period that meets the agreed
   RPO, then execute and record a restoration test. See
   [Database backups](https://supabase.com/docs/guides/platform/backups).
4. Triage every Supabase Security Advisor finding before production releases.
   After this migration the advisor reports zero errors. The remaining function
   warnings are the documented RLS/Realtime/domain-resolution allowlist, plus
   the `vector` extension location and disabled leaked-password protection.
5. Enable Vercel/GitHub MFA, least-privilege team roles, protected `main`, and
   required review/check rules.
6. Configure a stable `INTEGRATION_ENCRYPTION_KEY` in the production secret
   store. Rotation requires a versioned re-encryption plan.
7. Assign normal administrator access through Supabase Auth
   `app_metadata.system_role=admin`; keep environment allowlists for documented
   break-glass access only.
8. Centralize logs and alert on repeated authorization failures, administrator
   actions, webhook delivery anomalies, and audit-trigger failures.
9. Track the five remaining production dependency advisories. The registry does
   not yet publish the advisory-listed fixes for `@mariozechner/pi-coding-agent`
   0.73.2, its `extract-zip` 2.0.2 dependency, or
   `@ai-sdk/provider-utils` 3.0.98. Until releases are available, do not run the
   desktop agent on shared Linux hosts, do not import untrusted agent extension
   archives, and keep session-export HTML in the existing sandboxed viewer.

Supabase's current production checklist also recommends RLS, MFA, SSL
enforcement, network restrictions, Security Advisor review, and an appropriate
backup/PITR posture: [Production checklist](https://supabase.com/docs/guides/deployment/going-into-prod).

## Evidence cadence

- Per deployment: PR approval, CI results, migration hash, posture SQL output,
  anonymous probe output, and deployment identity/time.
- Monthly: vulnerability/dependency review, Security Advisor report, backup
  status, and incident queue review.
- Quarterly: user/vendor/production access reviews and sample restore test or
  backup validation.
- Annually: risk assessment, incident tabletop, vendor review, policy approval,
  security training, and full disaster-recovery exercise.

Evidence must be exported to a retention-controlled system separate from the
production database. Audit evidence that exists only in the system being
audited is not sufficient disaster-recovery evidence.

## Current security incident

The 2026-08-15 assessment confirmed that the anonymous Supabase role could read
rows from multiple server-only tables because RLS was disabled. Treat this as a
security incident, even if logs later show no malicious access:

1. Apply the hardening migration immediately. **Completed 2026-08-15.**
2. Preserve API/database logs for investigation before normal retention removes
   them.
3. Determine the exposure window and affected rows/users.
4. Revoke all legacy webhook signing secrets (the migration does this).
5. Evaluate notification obligations with counsel based on data accessed and
   applicable contracts/law.
6. Rotate any credential proven or reasonably suspected to have been exposed.
   Hashes of high-entropy API keys are not plaintext credentials, but the
   analysis and decision must be recorded.
7. Record containment, eradication, recovery, and lessons learned in the
   incident system.

Do not claim SOC 2 compliance or display a SOC logo until an auditor has issued
the applicable report and approved the claim.

## Production verification record — 2026-08-15

- Hardening migration dry-run completed inside a transaction and rolled back.
- Production migration then committed successfully.
- All public application tables have RLS enabled.
- No security-definer function retains an implicit `PUBLIC` grant.
- No sensitive table has an anonymous/public read policy.
- The anonymous Data API probe passed for all 55 server-only tables.
- Thirteen privileged tables have metadata-only audit capture for insert,
  update, and delete operations (39 trigger-operation entries).
- All active legacy plaintext webhook signing secrets were revoked.
- Supabase Security Advisor reports zero errors, down from 28 before the
  migration.
- Production dependency findings were reduced from 65 (27 high) to five (two
  high, three low); the remaining advisory-listed patched versions were not
  published in the package registry at verification time.
- A production smoke test verified authenticated library/admin access,
  structured document create/edit/reload, comments loading, unlisted sharing,
  anonymous share access, and deletion cleanup.

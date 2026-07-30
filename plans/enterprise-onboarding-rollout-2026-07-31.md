# HTML Docs Enterprise Onboarding and Rollout Plan

**Prepared for:** Friday, July 31, 2026 customer meeting

**Owner:** HTML Docs

**Purpose:** Deliver a safe, polished first enterprise onboarding while establishing the controls required for broader company deployment.

## 1. Executive outcome

The first enterprise customer should leave onboarding with:

1. A named company workspace with at least two administrators.
2. A verified company email domain.
3. A documented sharing policy that distinguishes employees, approved external guests, and public links.
4. SAML SSO connected and tested, or a dated plan for activating it after the pilot.
5. A real document created, edited, shared internally, and—if policy permits—shared with one external reviewer.
6. A clear support route, success criteria, and next checkpoint.

The product is suitable for a **guided enterprise pilot** after the launch checklist in this document is completed. Broad enterprise general availability should wait for the security, lifecycle, and compliance gates in section 11.

## 2. What is now available

### Workspace administration

- Company workspaces are separate from each employee’s Personal space.
- Workspace roles support owner, admin, and member.
- Owners can invite employees, promote administrators, and remove members.
- Invitations use Supabase Auth invitation email delivery and become active after sign-in.
- Workspace status supports active, suspended, and pending states.
- Security-relevant changes are recorded in a workspace audit log.
- The settings experience includes an enterprise-readiness checklist.

### Company identity

- Admins can add a company domain.
- Domain ownership is verified through a unique DNS TXT record.
- Automatic domain joining is opt-in and only available after verification.
- Common personal-email domains are rejected.
- SAML SSO can be configured against a Supabase SSO provider.
- SSO can be tested before enforcement.
- SSO enforcement is explicit and only available for an active connection.
- The workspace owner retains recovery access so an IdP failure does not lock out the company.

### Sharing governance

- Workspace policy can allow, require approval for, or block external sharing.
- Public links can be allowed, require approval, or be blocked.
- Link-based editing can be disabled independently.
- Document sharing changes go through server-side authorization rather than direct browser database writes.
- Workspace admins can manage sharing for workspace documents.
- External collaborators and link exposure are visible in a workspace inventory.
- Sharing changes are written to the workspace audit log.

### Commercial onboarding

- Pricing now includes a custom Enterprise tier.
- Enterprise buyers are sent to a dedicated enterprise page and contact form.
- Contact submissions are persisted as enterprise leads.
- The internal admin dashboard includes an enterprise pipeline with lead status management.

### Security foundation

- Enterprise workspace, member, domain, audit, lead, folder, document, and collaborator data are protected by Row Level Security where browser access exists.
- Tenant access is checked both by database policies and server-side access helpers.
- Suspended workspaces and suspended members lose access.
- Client-supplied workspace identifiers are validated before document creation.
- Collaborator emails are no longer generally visible to any authenticated user.
- User-scoped API credentials remain usable when interactive SSO is enforced.

## 3. Enterprise sharing model

| Scenario | Default recommendation | Who can configure it | Audit expectation |
| --- | --- | --- | --- |
| Personal document | Owner-only until deliberately shared | Document owner | Document-level activity |
| Workspace document | Visible to workspace members; edit rights remain explicit | Owner/admin | Workspace audit event |
| Employee invitation | Invite named company email | Owner/admin | Member invitation event |
| Verified-domain join | Off initially; enable after identity validation | Owner/admin | Domain/autojoin event |
| Named external guest | Allowed or approval-required according to company policy | Document owner when allowed; workspace admin always | Collaborator event with document and recipient |
| Anyone-with-link viewing | Block for regulated or confidential workspaces | Workspace owner policy; document manager within policy | Link policy event |
| Anyone-with-link editing | Off by default | Workspace owner policy plus document manager | Link role event |
| Public document | Treat as intentional publication, not collaboration | Document manager within workspace policy | Visibility event |

### Recommended first-customer defaults

- External sharing: **Approval required**
- Public links: **Blocked**
- Link editing: **Off**
- Domain auto-join: **Off during pilot**
- SSO requirement: **Off until the IdP test account succeeds**
- Default new member role: **Member**
- Administrator coverage: **Two named people**

### External sharing decision tree

1. Is the document intended for public publication?
   - If yes, use a public link only after content-owner approval.
   - If no, continue.
2. Does the recipient have a company account?
   - If yes, invite them to the workspace or grant named document access.
   - If no, continue.
3. Does workspace policy permit an external guest?
   - If allowed, add the exact recipient email with the minimum role.
   - If approval is required, an admin performs or approves the share.
   - If blocked, export a controlled copy or request a policy exception outside the product.
4. Review the external-access inventory during the weekly pilot check.

## 4. SSO onboarding runbook

HTML Docs uses Supabase Auth SAML SSO. The customer’s identity administrator must provide either a SAML metadata URL or metadata XML plus the company’s verified email domain.

### Before configuration

- Confirm the customer’s identity provider: Okta, Microsoft Entra ID, Google Workspace, OneLogin, or another SAML 2.0 provider.
- Obtain the customer’s primary and any alternate employee domains.
- Select two test identities:
  - one normal employee;
  - one workspace administrator.
- Keep the workspace owner’s recovery login available until rollout completion.
- Confirm the customer can configure the HTML Docs callback and entity identifiers supplied by Supabase.

### Provision the connection

1. Create the SAML provider in the HTML Docs Supabase project.
2. Bind the verified company domain to the provider.
3. Record the Supabase SSO provider UUID in Workspace settings.
4. Save the setup in `configuring` or `configured` state.
5. Use the Company SSO button on the HTML Docs login page with the employee test email.
6. Verify the returned session contains the expected `sso_provider_id`.
7. Confirm the employee reaches the correct workspace and cannot reach another tenant.
8. Confirm a normal password or OAuth session cannot enter the SSO-required workspace.
9. Confirm the workspace owner can still perform recovery.
10. Mark the connection active.
11. Enable **Require SSO for workspace access** only after both test identities pass.

### SSO acceptance tests

- Valid employee domain redirects to the correct IdP.
- Invalid or unconfigured domain gets a clear error and no workspace access.
- Successful SAML login creates or links the invited member.
- Suspended member cannot regain access through SSO.
- User from a different SSO provider cannot access the workspace.
- Deep links return the user to the intended workspace document.
- API keys continue to work for approved automations.
- Owner recovery access is documented and tested.

### Current SSO boundary

SAML sign-in is supported. Automated SCIM user and group provisioning is not yet implemented. During the pilot, membership changes are managed through invitations, verified-domain joining, and admin removal. SCIM is a production-scale roadmap gate if the customer requires automated deprovisioning.

## 5. Friday customer meeting: 45-minute agenda

### 0–5 minutes: success definition

- Confirm the pilot group, business use case, data sensitivity, and desired go-live date.
- Ask what “successful in the first week” means to the customer.
- Confirm the identity provider and external-collaboration needs.

### 5–12 minutes: workspace boundary

- Create or open the named company workspace.
- Show Personal versus company workspace separation.
- Assign the customer’s primary admin and invite a second admin.
- Explain member, admin, and owner responsibilities.

### 12–20 minutes: identity and employee access

- Add the company domain and show the DNS verification record.
- Explain that auto-join stays off until domain verification and pilot approval.
- Walk through the SSO setup card.
- If SAML metadata is ready, test Company SSO with the employee test account.
- Do not enforce SSO in the meeting unless the complete acceptance test passes.

### 20–30 minutes: first real document

- Import or create a document the customer actually cares about.
- Put it in the company workspace.
- Invite a pilot employee.
- Make one real edit and confirm collaboration/persistence.
- Show how workspace access differs from individual document access.

### 30–37 minutes: safe sharing

- Set external sharing to Approval required.
- Block public links and link editing for the pilot.
- Add one named external reviewer only if the customer wants this tested.
- Show the external-access inventory and the audit event.
- Ask who owns the weekly access review.

### 37–42 minutes: rollout agreement

- Confirm pilot members and the planned SSO enforcement date.
- Agree on the first-week success metrics.
- Identify a customer executive sponsor, workspace owner, identity admin, and support contact.
- Book a 30-minute checkpoint for three business days after launch.

### 42–45 minutes: close

- Recap what is active now and what remains gated.
- Send the onboarding summary, DNS record, SSO requirements, pilot roster template, and support route.
- Confirm the single next action for each owner.

## 6. Customer onboarding journey

### Phase 0 — Qualification and discovery

**Timing:** Before Friday or first 10 minutes of discovery

Capture:

- company name, domain, employee count, and expected pilot size;
- identity provider and identity-admin contact;
- primary use case and representative document;
- data classification and regulatory constraints;
- regions where data is stored or accessed;
- external-recipient types;
- approval requirements for public or external sharing;
- procurement, legal, DPA, and security-review contacts;
- desired rollout date and support expectations.

**Exit gate:** HTML Docs confirms the pilot scope does not depend on an unimplemented compliance requirement.

### Phase 1 — Admin setup

**Timing:** Day 0

1. Provision the Enterprise workspace.
2. Assign a workspace owner and at least one additional admin.
3. Verify the primary company domain.
4. Configure sharing defaults.
5. Configure SAML SSO, if metadata is available.
6. Create a dedicated pilot folder or document set.
7. Add the customer’s real first document.
8. Record all owners and next steps in the rollout tracker.

**Exit gate:** Readiness shows all required pilot controls complete, except an explicitly deferred SSO activation.

### Phase 2 — Admin pilot

**Timing:** Days 1–2

- Run the SSO acceptance tests.
- Test invite, role change, removal, and re-invitation.
- Test internal view and edit boundaries.
- Test one approved named external guest.
- Attempt and confirm rejection of a blocked public link.
- Review the audit log and external-access inventory.
- Validate email delivery and branded invitation copy.
- Confirm support escalation with the HTML Docs team.

**Exit gate:** No severity-1 access-control issue; identity and sharing tests signed off by the customer admin.

### Phase 3 — Employee pilot

**Timing:** Week 1, 5–20 employees

- Send a concise launch message with one use case and one call to action.
- Have every pilot user sign in through the intended identity route.
- Ask each user to open, edit, and share the pilot document internally.
- Hold optional 20-minute office hours on day 1.
- Review access, product usage, and support issues daily for the first three days.
- Enforce SSO only after the identity success rate meets the agreed threshold.

**Exit gate:** At least 90% activation, no unresolved critical access issue, and one repeatable team workflow completed.

### Phase 4 — Department rollout

**Timing:** Weeks 2–4

- Add departments in waves.
- Publish employee quick-start and admin operating procedures.
- Enable verified-domain auto-join only if the customer prefers just-in-time membership.
- Establish weekly external-access review.
- Establish monthly admin and inactive-member review.
- Train department champions.
- Track adoption by team and use case.

**Exit gate:** Support volume is stable, identity operations are repeatable, and the customer approves company-wide expansion.

### Phase 5 — Company-wide operation

**Timing:** After production gates

- Formalize service contacts and escalation severity.
- Complete security, privacy, DPA, retention, and deletion reviews.
- Define audit export and retention.
- Add SCIM if required for employee lifecycle automation.
- Review SSO certificate expiration and metadata changes quarterly.
- Conduct quarterly workspace access certification.

## 7. Roles and responsibilities

| Workstream | HTML Docs | Customer executive sponsor | Workspace owner/admin | Identity admin | Security/legal |
| --- | --- | --- | --- | --- | --- |
| Pilot outcomes | Accountable | Approves | Consulted | Informed | Informed |
| Workspace configuration | Supports | Informed | Accountable | Consulted | Consulted |
| Domain verification | Supports | Informed | Coordinates | Accountable | Informed |
| SAML configuration | Supports | Informed | Coordinates | Accountable | Consulted |
| Sharing policy | Recommends | Approves | Operates | Informed | Consulted |
| Employee rollout | Supports | Sponsors | Accountable | Supports | Informed |
| Security review | Responds | Escalates | Consulted | Consulted | Accountable |
| Incident response | Accountable for service | Informed | Coordinates users | Supports identity | Consulted |

## 8. Success metrics

### Activation

- Time from kickoff to workspace creation: under 5 minutes.
- Time from first employee sign-in to first meaningful edit: under 10 minutes.
- Time to first internally shared real document: under 15 minutes.
- Pilot invitation acceptance: at least 90% within two business days.
- Successful intended-route sign-ins: at least 98%.

### Governance

- Two active workspace administrators before employee rollout.
- 100% of company domains verified before auto-join.
- 100% of SSO-enforced sessions use the configured provider.
- Zero unapproved public links in restricted workspaces.
- All named external collaborators have an owner and purpose.
- Weekly external-access review completed during the pilot.

### Product value

- At least one real team workflow completed end to end.
- At least 60% of activated pilot users return in week one.
- Fewer than 0.25 onboarding support requests per activated user.
- Customer sponsor confirms a measurable reason to expand after the first-week review.

## 9. Enterprise packaging and sales workflow

### Enterprise package

The website presents Enterprise as a custom annual plan with:

- enterprise workspace and admin roles;
- SAML SSO and verified domains;
- governed external and public sharing;
- workspace audit activity;
- onboarding and priority support;
- a contact-based commercial process.

Do not promise a fixed seat price, SLA, compliance certification, data residency, or unlimited usage until commercial and operational terms are approved.

### Lead workflow

1. Buyer submits the Enterprise contact form.
2. The lead appears in Admin → Enterprise.
3. Owner changes status from New to Contacted.
4. Discovery captures identity, security, use case, seats, and timeline.
5. Qualified opportunities move to Qualified.
6. HTML Docs sends a written pilot scope and commercial proposal.
7. On signature, mark Won and provision the workspace.
8. Mark Lost with notes outside the product until reason tracking is added.

### Suggested response SLA

- Automated confirmation: immediately.
- Human response: within one business day.
- High-intent customer with a meeting booked: same business day.
- Security questionnaire acknowledgment: within one business day, with a delivery date.

## 10. Operating procedures

### Weekly during pilot

- Review pending invitations.
- Review administrators and suspended members.
- Review named external collaborators and public/link exposure.
- Review workspace audit activity.
- Review failed sign-ins and SSO complaints.
- Record adoption and support metrics.

### Monthly after rollout

- Certify workspace administrator membership.
- Remove stale or suspended users.
- Review external recipients and public documents.
- Confirm SAML metadata and certificate expiry dates.
- Review API credentials used by automations.
- Confirm the customer’s current security and legal contacts.

### Offboarding an employee

1. Disable the employee in the customer IdP.
2. Suspend or remove their workspace membership.
3. Reassign documents or responsibilities they own.
4. Revoke document-specific collaborator access if present.
5. Review their recent external sharing events.
6. Rotate any user-scoped automation credentials.

## 11. Production readiness gates and known gaps

### Must complete before Friday’s guided pilot

- [ ] Set `ADMIN_USER_EMAILS` to the exact production admin allowlist.
- [ ] Verify the correct Supabase production project and migration state.
- [ ] Confirm production SMTP delivery, sender domain, and invitation template.
- [ ] Create the customer workspace and two administrators.
- [ ] Obtain the customer’s IdP type, metadata, and test users.
- [ ] Agree on pilot sharing defaults.
- [ ] Prepare one representative customer document.
- [ ] Run the tenant-isolation and sharing smoke tests.
- [ ] Confirm a live support contact during onboarding.
- [ ] Prepare a written list of features that are pilot-ready versus roadmap.

### Must complete before broad enterprise GA

- Automated RLS integration tests covering two tenants, guests, suspended users, and SSO enforcement.
- Clean repository-wide TypeScript baseline; the current repository has pre-existing type errors outside this enterprise change.
- SCIM or another automated employee provisioning/deprovisioning path for customers that require it.
- Formal audit-log retention, export, and tamper-evidence policy.
- Customer-configurable retention and defensible deletion workflow.
- Documented backup, restore, disaster recovery, RTO, and RPO.
- Incident response plan with severity definitions and notification commitments.
- Production email deliverability monitoring.
- SSO certificate-expiry monitoring and rotation runbook.
- Security questionnaire response pack and architecture/data-flow diagrams.
- Approved privacy policy, DPA, subprocessor list, and enterprise terms.
- Evidence for any claimed certification; do not imply SOC 2, ISO 27001, HIPAA, or regulatory compliance without completed evidence.
- Rate-limit and abuse testing for invitations, contact submissions, and share creation.
- Admin export for member, sharing, and audit inventories.
- Customer-visible session/device management if required.
- Formal support SLA and escalation coverage.

### Risk register

| Risk | Pilot mitigation | Long-term treatment |
| --- | --- | --- |
| IdP misconfiguration locks out employees | Test two identities before enforcement; retain owner recovery | SSO health checks and break-glass procedure |
| External link exposes confidential material | Block public links by default | Approval workflow and periodic access certification |
| Employee leaves but retains access | Remove membership during pilot offboarding | SCIM deprovisioning and lifecycle alerts |
| Domain auto-join enrolls unintended users | Keep off until verified and approved | Domain ownership renewal and join-event review |
| Email invitation is delayed or marked spam | Confirm SMTP and send a test before launch | Deliverability monitoring and branded templates |
| Cross-tenant access regression | Server checks plus RLS | Automated two-tenant integration suite in CI |
| Buyer expects certifications not held | State pilot scope and evidence honestly | Complete compliance program before making claims |
| Audit history is insufficient for investigation | Retain current workspace events and manual review | Defined retention, export, and immutable storage |

## 12. Go/no-go decision

### Go for a guided pilot when

- identity and sharing defaults are agreed;
- the production environment passes the tenant and sharing smoke tests;
- two customer administrators are active;
- the customer understands any deferred SSO or compliance item;
- a real workflow and pilot group are named;
- HTML Docs can provide hands-on support during launch.

### No-go or narrow the scope when

- the customer requires a certification or contractual control not yet available;
- SSO must be mandatory but cannot be tested before launch;
- the customer requires SCIM for day-one deprovisioning;
- confidential data would depend on public links;
- the production email or database environment is not verified;
- a critical tenant-isolation or authorization test fails.

## 13. Customer-facing follow-up template

**Subject:** Your HTML Docs enterprise pilot — owners and next steps

Thank you for setting up your HTML Docs company workspace today. We agreed that the pilot will focus on **[use case]** with **[pilot group]**.

Your workspace owner is **[name]**, your second administrator is **[name]**, and your identity administrator is **[name]**. External sharing is set to **[policy]** and public links are **[policy]**.

Before launch:

1. **Customer identity admin:** publish the domain-verification record and provide/test SAML metadata by **[date]**.
2. **Customer workspace owner:** confirm the pilot roster and representative document by **[date]**.
3. **HTML Docs:** confirm the workspace, invitations, sharing tests, and support contact by **[date]**.

We will review activation, sign-in success, first-document completion, and external-access inventory at **[checkpoint date/time]**. Please send urgent pilot issues to **[support route]**.

## 14. Internal Friday checklist

- [ ] Enterprise page and contact form open correctly on desktop and mobile.
- [ ] Test lead is visible in the admin dashboard, then clearly marked as test data.
- [ ] Customer workspace is pre-created if company details are known.
- [ ] Two admin invitation paths are ready.
- [ ] DNS TXT instructions are copied and understandable.
- [ ] SSO metadata requirements are ready to send.
- [ ] Login deep link returns to the customer workspace.
- [ ] Sharing policy is set to the recommended pilot defaults.
- [ ] A blocked public-link attempt has been demonstrated in staging.
- [ ] A named external guest has been demonstrated in staging.
- [ ] External-access inventory and audit events are visible.
- [ ] Representative customer document is ready.
- [ ] Support owner is available during the meeting.
- [ ] Three-business-day checkpoint is held on the calendar.

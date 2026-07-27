# Marketing Context

*Last updated: 2026-07-26*
*Status: Auto-drafted from the product, live site, aggregate usage data, package metadata, and market research. Items marked **Hypothesis** need validation through customer conversations.*

## Product Overview

**One-liner:** HTML Docs is the collaborative review layer for AI-generated HTML: publish from an agent or terminal, collect feedback on the live artifact, and revise the same link.

**What it does:** HTML Docs turns static HTML into an editable, shareable document with comments, version history, and real-time collaboration. Agents can publish, read, edit, comment on, and version artifacts through a CLI, API, or skill. The same production system can also turn source material into designed documents, narrated HTML videos, and complete learning courses.

**Product category:** Agent-native artifact publishing and collaborative review.

**Product type:** SaaS with web, desktop, CLI, API, MCP, and agent-skill surfaces.

**Business model:** Freemium. Public pricing at audit time: Free, Starter at $10/month, Pro at $29/month, and Business at $49/month, plus optional AI-credit top-ups.

## Target Audience

**Target companies:** **Hypothesis:** AI-forward agencies and consultants repeatedly delivering HTML prototypes, reports, dashboards, or strategy artifacts to clients. Product and design-engineering teams using Codex, Claude Code, Cursor, or similar agents are the second segment. Initial focus should be small teams rather than broad enterprise procurement.

**Decision-makers:** Agency owner, consultant, technical founder, or product/design-engineering lead. In a team sale, security and IT become technical influencers.

**Primary use case:** Turn an HTML artifact created by an AI agent into a durable link that non-technical collaborators can review, comment on, and help revise.

**Jobs to be done:**

- Publish an agent-generated report, plan, dashboard, or prototype without setting up a deployment.
- Get precise feedback on the rendered artifact instead of collecting vague messages or screenshots.
- Let the agent consume that feedback and revise the same artifact without losing context or history.

**Use cases:**

- Share a Codex- or Claude-generated implementation plan with a product or engineering team.
- Send a live HTML report or prototype to a client and capture anchored comments.
- Produce a source-grounded document, explainer video, or course when the deliverable must teach rather than merely exist.

**Initial economic buyer:** **Hypothesis:** the agency or consultant responsible for getting a client deliverable approved. Sell faster, clearer client approval; use HTML collaboration to explain the mechanism.

**Deprioritized audience:** Hobbyists and one-off publishers whose needs are adequately served by screenshots or free static hosting.

## Personas

| Persona | Role | Cares about | Challenge | Value we promise |
|---|---|---|---|---|
| Agent power user | User / champion | Speed, fidelity, automation | Rich local artifacts die in a folder or become screenshots | One command creates a durable reviewable link |
| Product or engineering lead | Reviewer / decision maker | Clarity, control, auditability | Agent work is difficult to review and steer | Comment directly on the rendered work and keep versions |
| Agency or consultant | Economic buyer | Client experience, brand, repeatability | Hosting and feedback are fragmented across tools | Branded delivery, controlled sharing, and reusable workflows |
| Security or IT lead | Technical influencer | Access, data handling, governance | Random HTML attachments and public links create risk | **Hypothesis:** controlled access, audit trails, and clear data policies |

## Problems & Pain Points

**Core problem:** AI agents can produce useful HTML artifacts faster than teams can distribute, review, and maintain them.

**Why alternatives fall short:**

- Deployment platforms are powerful but add repository, build, and hosting overhead to what is often a review artifact.
- File attachments and screenshots lose interaction, create version confusion, and make feedback imprecise.
- General document tools do not preserve the rendered HTML experience or provide an agent-native revision loop.

**What it costs them:** Review cycles slow down, context fragments across chat and files, and high-effort artifacts become disposable.

**Emotional tension:** “This is useful, but how do I send it, know which version is current, and get actionable feedback without creating another project?”

## Competitive Landscape

| Competitor | Type | How they differ |
|---|---|---|
| ShareHTML | Direct | Strong “Google Docs for HTML” collaboration story; HTML Docs must prove its deeper agent revision loop and broader production system |
| Artifact Share | Direct | Strong organizational sharing, access, CLI, and MCP story; HTML Docs must clarify its review/edit differentiation |
| BinHTML | Direct | Clear artifact-hosting category and a broad high-intent content footprint; HTML Docs has a richer collaborative editing surface |
| Handoff / StelaSpace / Mistra | Direct | Strong durable-link, privacy, and client-delivery wedges; HTML Docs currently communicates more capabilities but less focus |
| Artifact Review / Artefact / StetFlow | Direct | Explicit AI-artifact review positioning, free reviewer access, and agent-oriented workflows increase urgency; competitor offers do not prove customer traction |
| SnapFeed / Volley / Annot | Adjacent | Existing visual-feedback tools demonstrate agency and freelancer software budgets in roughly the $19–$59/month range |
| Netlify Drop, Vercel, Cloudflare Pages | Secondary | Excellent deployment platforms; heavier than a disposable or review-first artifact workflow |
| Google Docs, Notion, Coda | Secondary | Familiar collaboration; do not preserve arbitrary interactive HTML or agent-native publishing |
| Raw files, screenshots, Slack attachments | Status quo | Easy to send once, but interactive behavior, versioning, and precise review are lost |

## Differentiation

**Key differentiators:**

- Imported HTML is decomposed into editable regions rather than treated only as an opaque hosted file.
- Human comments, versions, and agent API operations live around the same artifact.
- A single skill can produce designed documents, deterministic narrated videos, and source-grounded courses from the same source.
- Anonymous one-command publishing lowers initial friction.

**How we do it differently:** HTML Docs treats generated HTML as a living collaboration object: publish, review, revise, and republish without rebuilding the delivery workflow.

**Why that's better:** The artifact remains high-fidelity for the reader and structured enough for a human and agent to keep improving together.

**Why customers choose us:** **Hypothesis:** the shortest path from “my agent created this” to “the right people reviewed it and the agent applied the feedback.”

## Paid Validation Offer

**Founding offer:** “Bring your next AI-generated deliverable. HTML Docs will turn it into a live client-review link, preserve the rendered experience, and give your agent structured feedback to revise the same artifact.”

**Price hypotheses:**

- Creator: $19/month; reviewers always free.
- Studio: $39–$59/month; client workspaces and unlimited reviewers.

**Thirty-to-forty-five-day proof ladder:**

1. Recruit 15 qualified agency, consultant, or product-team prospects.
2. Get at least five to use HTML Docs on a real deliverable.
3. Obtain at least three real founding-plan payments.
4. Observe at least 10 complete publish → external comment → revision loops.

**Acquisition order:**

1. Existing HTML Docs users showing high-intent publishing, sharing, commenting, or multi-day behavior.
2. Public workflow signals from agencies and consultants discussing AI-generated prototypes, HTML deliverables, or fragmented client feedback.
3. Agent-ecosystem distribution through a free HTML Review skill/CLI workflow.

**Automation boundary:** Automate lead detection, scoring, outreach drafts, onboarding, lifecycle prompts, payment asks, and weekly synthesis. Require approval for contact policy and each outbound batch. Never scrape private communities or send unreviewed messages.

**Kill or reposition if:** fewer than five of 15 qualified prospects use it on real work; nobody pays after experiencing a complete review loop; fewer than 20% of shared artifacts receive external feedback; or the agent revision step does not produce meaningful time savings.

## Objections

| Objection | Response |
|---|---|
| “Why not use Vercel or Netlify?” | Use a deployment platform for maintained applications. Use HTML Docs when the deliverable is a reviewable artifact and the feedback loop matters more than infrastructure. |
| “Why not attach the HTML file?” | Attachments create trust, version, and feedback problems. HTML Docs provides a durable browser link with comments and history. |
| “Is it safe to publish agent-generated HTML?” | The product must make sandboxing, visibility, indexing, retention, and access controls explicit. This is currently a trust gap in the marketing story. |
| “The product seems to do too many things.” | Lead with collaborative artifact review. Present videos and courses as an advanced production extension, not a competing homepage category. |

**Anti-persona (NOT a good fit):** Teams seeking a full production web-app deployment platform, a general-purpose word processor, or enterprise adoption before security, compliance, and access-control proof is complete.

## Switching Dynamics

**Push (away from current):** Screenshots lose interactivity; HTML attachments feel unsafe; deployment feels excessive; feedback lands in Slack without anchors; versions drift.

**Pull (toward us):** One-command publishing, rendered fidelity, comments on the artifact, version history, and an agent that can revise from feedback.

**Habit (keeping them stuck):** Everyone already knows how to paste a file into Slack or deploy a repo to Vercel.

**Anxiety (about switching):** Security and privacy of arbitrary HTML, link visibility, indexing behavior, product maturity, and whether collaborators must create accounts.

## Customer Language

**Verified HTML Docs customer language:** Not yet available in the audited sources.

**Market language observed across competing products and community discussions:**

- “Can you send me the link?”
- “Which artifact is current?”
- “Deployment is the wrong tool.”
- “How do I share a rendered HTML file with a non-technical client and get structured feedback?”

**How the product should be described:**

- “Publish the artifact, collect inline feedback, and let your agent revise the same link.”
- “The collaborative review layer for AI-generated HTML.”

**Words to use:** artifact, live page, review, inline comments, same link, agent-generated, revise, publish, no setup, source-grounded.

**Words to avoid:** revolutionary, magical, all-in-one, AI-powered document platform, generic “create beautiful content” language.

| Term | Meaning |
|---|---|
| Artifact | A rendered report, plan, dashboard, prototype, explainer, or similar work product created by a human or agent |
| Region | An independently editable block extracted from imported HTML |
| Review loop | Publish → collaborator comments → agent or human revision → updated version |
| Published page | A durable hosted page under an HTML Docs URL or custom domain |
| Source-grounded | Substantive claims are tied to frozen evidence records |

## Brand Voice

**Tone:** Direct, technical, calm, and quietly opinionated.

**Style:** Outcome-first, concrete, concise, and visually literate.

**Personality:** Capable, pragmatic, precise, collaborative, inventive.

**Voice DO's:** Show the exact workflow; use commands and real artifacts; distinguish evidence from hypotheses; make trade-offs explicit.

**Voice DON'T's:** Stack unrelated features in one sentence; rely on trend quotes as product proof; overclaim automation, security, or customer outcomes.

## Style Guide

**Grammar:** Sentence case, active voice, short paragraphs, em dashes used sparingly.

**Capitalization:** “HTML Docs” for the product; “HTML” and “API” uppercase; “Codex,” “Claude Code,” and “Cursor” as branded.

**Formatting:** Lead with the bottom line. Use diagrams for workflows, tables for comparisons, and commands in monospace.

**Preferred terms:** “publish,” “review,” “revise,” “artifact,” “live page,” and “agent workflow.”

## Proof Points

**Metrics captured on 2026-07-26/27:**

- 929 npm downloads for `@html-docs/cli` in the last month; 841 occurred in the last reported week. Downloads are a distribution signal, not a user count.
- 1,065 documents in the product database; 341 anonymously owned published documents.
- 131 user accounts; 61 have created a document; 16 have published at least one document.
- 7,530 page views and 27 unique visitor IDs in the last 30 days, but usage is dominated by authenticated/product activity and cannot yet support acquisition attribution.
- One active Starter subscription was present at audit time.

**Customers:** No approved customer logos found.

**Testimonials:** No product-specific HTML Docs testimonials found. Current homepage quotes validate the broader “HTML is the new Markdown” trend, not the product.

**Market pricing evidence:** Visual-feedback products currently list plans in roughly the $19–$59/month range, and one emerging AI-artifact review competitor lists a $12/month creator plan. This supports category-level budgets only; it does not establish HTML Docs demand or competitor revenue.

| Value Theme | Supporting Proof |
|---|---|
| Agent distribution | Public CLI, API, MCP, and agent skill; recent npm download activity |
| Artifact collaboration | Region-based editing, comments, versions, sharing, and real-time sync in the codebase |
| Broad production capability | Designed docs, deterministic HTML video, and course workflows exist in the product and skill |
| Low-friction publishing | Anonymous CLI/curl publishing and public pages are implemented |

## Content & SEO Context

**Target keywords:**

| Cluster | Primary Keyword | Secondary Keywords | Intent |
|---|---|---|---|
| Share AI HTML | share AI-generated HTML | share Claude artifact, share Codex HTML, host AI artifact | Commercial |
| Collaborative review | review HTML with comments | Google Docs for HTML, inline comments on HTML, collaborate on HTML | Commercial |
| Agent publishing | publish HTML from command line | HTML publishing CLI, agent artifact hosting, MCP publish HTML | Commercial |
| Workflow education | HTML is the new Markdown | AI artifact workflow, agent-generated reports, HTML vs Markdown for AI | Informational |
| Alternatives | AI artifact hosting | ShareHTML alternative, BinHTML alternative, Netlify Drop alternative | Commercial comparison |

**Internal links map:**

| Page | URL | Use for | Anchor text |
|---|---|---|---|
| Homepage | `/` | Category and primary workflow | collaborative review for AI-generated HTML |
| Agent workflow | `/agents` | Skill install and source-to-output workflow | use HTML Docs with Codex or Claude Code |
| Developers | `/developers` | CLI, API, and MCP | publish HTML from the command line |
| Showcase | `/showcase` | Product proof | see real HTML Docs outputs |
| Pricing | `/pricing` | Packaging | HTML Docs pricing |
| Learn | `/learn` | Interactive product education | try the review workflow |

**Writing examples:**

- `/agents` — strong evidence-led teaching and clear source-to-output model.
- `/showcase` — demonstrates real output depth, but needs a more explicit conversion path.
- Homepage hero — visually strong, but the story needs one wedge and one primary CTA.

## Goals

**Business goal:** Establish a repeatable acquisition-to-retention loop for the collaborative AI-artifact review wedge, then expand into advanced explanation and course production.

**Primary conversion action:** Publish a first artifact and send it to a collaborator.

**North-star behavior:** A successful review loop in a week: an artifact is published, a non-owner comments, and a revision follows on the same artifact.

**Current metrics:** Baseline acquisition and lifecycle attribution are incomplete. Existing page-view and database counts are directional; event-level tracking is the first operational priority.

**Paid-validation gates:** At least five of 15 qualified prospects use the product on real work, at least three make a real payment, and at least 20% of shared artifacts receive non-owner feedback. Paid acquisition remains locked until these gates and the core event-coverage gate pass.

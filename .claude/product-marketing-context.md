# Marketing Context

*Last updated: 2026-08-16*

## Product Overview

**One-liner:** HTML Docs turns generated or imported HTML into a shareable, editable document with comments, versions, publishing controls, and agent APIs.
**What it does:** Users import HTML, documents, PDFs, meeting material, or AI-generated artifacts, then review and revise them as editable regions or structured documents. Teams can collaborate in real time, publish pages and sites, and let authorized agents read feedback and update the same artifact.
**Product category:** AI artifact publishing and collaborative HTML document editing.
**Product type:** SaaS web application with API, MCP, CLI, and desktop integrations.
**Business model:** Free and paid plans, with usage-based feature limits and enterprise rollout options. Do not quote prices without checking the current pricing page.

## Target Audience

**Target companies:** AI-native teams, software companies, agencies, creators, and enterprises that generate HTML artifacts or documents and need a reviewable handoff.
**Decision-makers:** Individual builders, engineering and product leads, design or marketing leads, and security/IT buyers for enterprise rollouts.
**Primary use case:** Turn an AI-generated or static HTML artifact into a durable link where people and agents can review, comment, edit, version, and republish it.
**Jobs to be done:**
- Publish generated HTML without setting up a separate deployment project.
- Collect comments on the real artifact and revise the same link.
- Preserve design and interactivity while making content editable and governable.
**Use cases:**
- A developer publishes a generated dashboard for stakeholder review.
- A team imports a document or meeting transcript and edits it together.
- An agent reads comments through the API and updates the affected regions.

## Personas

| Persona | Role | Cares about | Challenge | Value we promise |
|---|---|---|---|---|
| AI builder | User/champion | Fast publishing, fidelity, iteration | Generated HTML is awkward to share and revise | One durable, editable review link |
| Product or design lead | Reviewer/decision maker | Clear feedback and version history | Screenshots and chat threads lose context | Comments attached to the live artifact |
| Engineering lead | Technical buyer | APIs, reliability, security boundaries | One-off hosting creates maintenance work | A programmable collaboration layer |
| Security or IT lead | Technical influencer | Identity, access, retention, vendor risk | Public links and AI processing can be ambiguous | Explicit visibility and honest data boundaries |

## Problems & Pain Points

**Core problem:** AI can create a polished artifact quickly, but sharing, reviewing, revising, and governing that artifact still requires fragmented tools.
**Why alternatives fall short:**
- Static hosting publishes a result but does not create a document review workflow.
- Screenshots and recordings separate feedback from the editable source.
- Traditional document editors cannot faithfully preserve arbitrary HTML design and interactions.
**What it costs them:** Repeated exports, duplicated links, manually translated feedback, and unclear ownership of the latest version.
**Emotional tension:** Builders want the speed of generation without losing control, trust, or review quality.

## Competitive Landscape

| Competitor | Type | How they fall short |
|---|---|---|
| ShareHTML and paste-to-host tools | Direct | Verify current capabilities; often focus on link creation rather than region editing, comments, versions, and agent follow-up |
| Vercel, Netlify, and static hosting | Secondary | Strong deployment platforms, but collaboration and document review require additional systems |
| Google Docs and Notion | Secondary | Excellent document workflows, but arbitrary interactive HTML loses fidelity |
| Screenshots, PDFs, and chat attachments | Indirect | Easy to send, difficult to revise in place or connect to structured agent actions |

## Differentiation

**Key differentiators:**
- Region-based editing that preserves the surrounding HTML design.
- Comments, versions, sharing, realtime collaboration, and agent APIs around the same artifact.
- Both document-style structured editing and arbitrary imported HTML workflows.
**How we do it differently:** HTML Docs treats the artifact as a collaborative document rather than only a deployed web page.
**Why that's better:** Feedback remains anchored to editable content, and humans or agents can revise the same durable link.
**Why customers choose us:** Fast publishing, visual fidelity, review context, and programmable follow-up.

## Objections

| Objection | Response |
|---|---|
| "Can I trust it with private documents?" | Explain access controls, subprocessors, AI boundaries, retention, and the fact that HTML Docs is not zero-knowledge or end-to-end encrypted. |
| "Why not deploy it myself?" | Self-hosting solves delivery; HTML Docs adds editing, comments, versions, sharing controls, and agent workflows. |
| "Will imported HTML still work?" | HTML Docs preserves the shell and supported interactions, while isolating untrusted executable content and exposing editable regions. |

**Anti-persona (NOT a good fit):** Workloads requiring a zero-knowledge service, customer-managed encryption keys, regulated-data support without the required agreements, or a production application platform with backend compute and uptime guarantees.

## Switching Dynamics

**Push:** Re-exporting artifacts, feedback scattered across tools, and fragile one-off links.
**Pull:** Publish quickly, comment on the live result, and revise the same URL.
**Habit:** Existing document editors, screenshots, and familiar deployment workflows.
**Anxiety:** Data access, executable HTML, fidelity, vendor lock-in, and whether AI providers receive content.

## Customer Language

No verified voice-of-customer quote corpus is stored in this repository. Do not fabricate or present paraphrases as customer quotes.

**Words to use:** publish, review, editable regions, comments, same link, private, shared by link, public, agent, explicit access.
**Words to avoid:** military-grade, bank-grade, unhackable, zero-knowledge, end-to-end encrypted, fully compliant, or any certification claim without evidence.

| Term | Meaning |
|---|---|
| Editable region | A stable block of imported HTML that can be edited and synchronized independently. |
| Structured document | A document-style editor backed by structured content and realtime collaboration. |
| Shared by link | Anyone holding the unlisted URL or token can receive the configured access. |
| Published | A document intentionally exposed as a standalone page or site. |

## Brand Voice

**Tone:** Professional, friendly, candid.
**Style:** Direct, conversational, technically precise when the distinction matters.
**Personality:** Capable, calm, transparent, practical, builder-oriented.
**Voice DO's:** Lead with the answer, use plain language, name limitations, distinguish access control from indexing, and connect features to concrete workflows.
**Voice DON'Ts:** Use hype, imply certifications, obscure important limits, invent proof, or describe policy controls as cryptographic impossibility.

## Style Guide

**Grammar:** Active voice, short paragraphs, sentence case headings, and contractions where natural.
**Capitalization:** Product name is “HTML Docs.” Use “AI,” “API,” “MCP,” and “HTML” in capitals.
**Formatting:** Use compact sections, descriptive links, and bullets for procedures or exact commitments.
**Preferred terms:** private document, shared link, public page, authorized operator, service provider, AI feature, document content.

## Proof Points

**Verified product evidence:**
- Imported HTML is split into independently editable regions while preserving a surrounding shell.
- The product supports comments, versions, realtime synchronization, sharing controls, sites, webhooks, API, MCP, and agent workflows.
- Production database tables use row-level security and the application has a repeatable anonymous-access verification probe.

Do not claim customer counts, time savings, compliance certifications, or security outcomes without current evidence.

| Value Theme | Supporting Proof |
|---|---|
| Review in context | Region-anchored comments and live document rendering |
| Revise the same artifact | Editable regions, structured documents, versions, and APIs |
| Explicit visibility | Private, link-shared, and public publishing modes |

## Content & SEO Context

**Target keywords:**

| Cluster | Primary Keyword | Secondary Keywords | Intent |
|---|---|---|---|
| Publishing | publish AI-generated HTML | host AI artifact, share generated HTML | Commercial/informational |
| Collaboration | HTML collaboration | comment on HTML, editable HTML review | Commercial |
| Agents | agent artifact publishing | MCP HTML documents, Codex HTML publishing | Commercial/informational |
| Trust | HTML Docs data privacy | private HTML publishing, AI document privacy | Informational |

**Internal links map:**

| Page | URL | Use for | Anchor text |
|---|---|---|---|
| Create | /create | Primary creation flow | Publish a page |
| Security | /security | Publishing and access boundaries | Security controls |
| Data privacy | /data-privacy | Plain-language data commitments | Data privacy guarantees |
| Privacy policy | /privacy | Formal processing terms | Privacy Policy |
| Developers | /developers | API, MCP, and agent integration | Developer documentation |

**Writing examples:**
- `/security` — candid, boundary-led trust language.
- `/faq` — direct answers with minimal jargon.
- `/guides` — practical educational structure.

## Goals

**Business goal:** Make HTML Docs the default collaboration and publishing layer for AI-generated artifacts.
**Conversion action:** Create or import the first artifact, then share it for review.
**Current metrics:** Not documented in this context; verify analytics before quoting.

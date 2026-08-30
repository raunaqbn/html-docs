# Marketing Context

*Last updated: 2026-08-30*

## Product Overview

**One-liner:** HTML Docs is the shared drive for AI artifacts: people and agents organize, edit, review, comment on, and share generated work together in one place.
**What it does:** AI-generated documents, images, audio, video, webpages, research, and plans live in one organized drive instead of separate tool libraries and chat threads. Teams share the same artifact, edit together, comment on exact sections, review versions, and let a person or connected agent make the next revision. The same collaboration layer supports spec-driven development, reports, dashboards, explainers, and other substantial agent output.
**Product category:** Collaborative drive for AI-generated artifacts.
**Product type:** SaaS web application with API, MCP, CLI, and desktop integrations.
**Business model:** Free and paid plans, with usage-based feature limits and enterprise rollout options. Do not quote prices without checking the current pricing page.

## Target Audience

**Target companies:** Personal-agent users, AI-native teams, software companies, agencies, creators, and enterprises that receive substantial agent output and need a readable, shareable handoff.
**Decision-makers:** Individual builders, engineering and product leads, design or marketing leads, and security/IT buyers for enterprise rollouts.
**Primary use case:** Keep AI-generated artifacts in one shared drive where people and agents can organize, edit, review, comment, and revise together.
**Jobs to be done:**
- Shape requirements, flows, constraints, and acceptance criteria into one structured specification.
- Review product decisions in context before development begins.
- Give a coding agent or development team an approved source to build from.
- Turn a wall of agent-generated text into a visually organized document.
- Give an agent answer a durable URL that can be shared outside the chat.
- Publish generated HTML without setting up a separate deployment project.
- Collect comments on the real artifact and revise the same link.
- Preserve design and interactivity while making content editable and governable.
**Use cases:**
- A product team turns requirements and research into an HTML spec, reviews decisions together, and hands the approved document to its coding agent.
- An OpenClaw user asks the agent to turn a long research answer into a polished HTML Doc.
- An Instinct user turns a long plan or research result into a page worth sharing with other people.
- A developer publishes a generated dashboard for stakeholder review.
- A team imports a document or meeting transcript and edits it together.
- An agent reads comments through the API and updates the affected regions.

## Personas

| Persona | Role | Cares about | Challenge | Value we promise |
|---|---|---|---|---|
| AI builder | User/champion | Fast publishing, fidelity, iteration | Generated HTML is awkward to share and revise | One durable, editable review link |
| Personal-agent user | User/champion | Readability, sharing, low-friction output | Useful agent work arrives as a long chat response | A beautiful HTML page created by the agent |
| Product or design lead | Reviewer/decision maker | Clear feedback and version history | Screenshots and chat threads lose context | Comments attached to the live artifact |
| Engineering lead | Technical buyer | APIs, reliability, security boundaries | One-off hosting creates maintenance work | A programmable collaboration layer |
| Security or IT lead | Technical influencer | Identity, access, retention, vendor risk | Public links and AI processing can be ambiguous | Explicit visibility and honest data boundaries |

## Problems & Pain Points

**Core problem:** AI artifacts and the feedback around them are scattered across private tool libraries, chats, documents, screenshots, and links. Teams cannot easily find the current version, work on it together, or keep comments and revisions attached to the same source.
**Why alternatives fall short:**
- Chat messages are optimized for conversation, not for presenting substantial finished work.
- Static hosting publishes a result but does not create a document review workflow.
- Screenshots and recordings separate feedback from the editable source.
- Traditional document editors cannot faithfully preserve arbitrary HTML design and interactions.
**What it costs them:** Good agent work goes unread, users manually reformat answers, and recipients receive screenshots, pasted text, or raw files instead of a clear page.
**Emotional tension:** Users feel that the agent did the hard work, but the result still looks unfinished and is awkward to hand to another person.

## Competitive Landscape

| Competitor | Type | How they fall short |
|---|---|---|
| ShareHTML and paste-to-host tools | Direct | Verify current capabilities; often focus on link creation rather than region editing, comments, versions, and agent follow-up |
| Vercel, Netlify, and static hosting | Secondary | Strong deployment platforms, but collaboration and document review require additional systems |
| Google Docs and Notion | Secondary | Excellent document workflows, but arbitrary interactive HTML loses fidelity |
| Screenshots, PDFs, and chat attachments | Indirect | Easy to send, difficult to revise in place or connect to structured agent actions |

## Differentiation

**Key differentiators:**
- One layer for drafting, reviewing, approving, and handing a specification into development.
- A direct path from long agent output to a polished, responsive HTML page.
- Region-based editing that preserves the surrounding HTML design.
- Comments, versions, sharing, realtime collaboration, and agent APIs around the same artifact.
- A familiar shared-drive model for organizing every AI artifact while people and agents collaborate on the same source.
- Both document-style structured editing and arbitrary imported HTML workflows.
**How we do it differently:** HTML Docs treats the specification as a collaborative, programmable document rather than a static handoff or only a deployed web page.
**Why that's better:** Product intent, review feedback, and implementation context remain attached to one durable source that people and agents can revisit.
**Why customers choose us:** Clear specifications, contextual review, visual fidelity, fast publishing, and programmable follow-up.

## Objections

| Objection | Response |
|---|---|
| "Can I trust it with private documents?" | Explain access controls, subprocessors, AI boundaries, retention, and the fact that HTML Docs is not zero-knowledge or end-to-end encrypted. |
| "Why not deploy it myself?" | Self-hosting solves delivery; HTML Docs adds editing, comments, versions, sharing controls, and agent workflows. |
| "Will imported HTML still work?" | HTML Docs preserves the shell and supported interactions, while isolating untrusted executable content and exposing editable regions. |

**Anti-persona (NOT a good fit):** Workloads requiring a zero-knowledge service, customer-managed encryption keys, regulated-data support without the required agreements, or a production application platform with backend compute and uptime guarantees.

## Switching Dynamics

**Push:** Walls of text, manual reformatting, feedback scattered across tools, and fragile one-off links.
**Pull:** Turn the answer into a beautiful page, share it quickly, and revise the same URL.
**Habit:** Existing document editors, screenshots, and familiar deployment workflows.
**Anxiety:** Data access, executable HTML, fidelity, vendor lock-in, and whether AI providers receive content.

## Customer Language

No verified voice-of-customer quote corpus is stored in this repository. Do not fabricate or present paraphrases as customer quotes.

**User-provided customer language:** “a wall of text,” “view it in nice HTML,” “Google Drive for AI artifacts,” and “the layer which is used for spec-driven development, where specs are reviewed and then eventually used to develop.” Treat these as directional language until supported by a larger verbatim quote set.

**Words to use:** shared drive for AI artifacts, work on it together, edit together, comments in context, same artifact, spec-driven development, reviewed spec, build from the spec, implementation context, wall of text, beautiful page, nice HTML, worth reading, easy to share, publish, review, same link, private, shared by link, agent.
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
- HTML Docs includes a first-party skill installation path for OpenClaw.
- Imported HTML is split into independently editable regions while preserving a surrounding shell.
- The product supports comments, versions, realtime synchronization, sharing controls, sites, webhooks, API, MCP, and agent workflows.
- Production database tables use row-level security and the application has a repeatable anonymous-access verification probe.

Do not claim customer counts, time savings, compliance certifications, or security outcomes without current evidence.

**User-reported traction:** A meaningful group of current HTML Docs users uses OpenClaw. This is strong positioning input, but the exact count and usage pattern are not documented here; quantify them before using numerical public claims.

| Value Theme | Supporting Proof |
|---|---|
| Review before development | Region-anchored comments, editable regions, versions, and one shared document |
| Build from an approved source | API, MCP, and agent workflows can read and revise the same HTML Doc |
| Make agent work readable | Agents can create polished, responsive HTML documents instead of returning only chat text |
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
| Personal agents | format OpenClaw output | OpenClaw HTML report, Instinct agent output | Commercial/informational |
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

**Business goal:** Make HTML Docs the default shared drive and collaboration layer for AI artifacts, with spec-driven development as a high-value workflow inside that broader category.
**Conversion action:** Add an AI artifact to a shared drive, invite collaborators, and keep edits, comments, versions, and agent revisions connected to the same source.
**Current metrics:** Not documented in this context; verify analytics before quoting.

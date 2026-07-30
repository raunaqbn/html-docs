# HTML Docs Backlink Strategy

**Started:** 2026-07-29

**Primary domain:** https://www.html-docs.com

**Canonical campaign page:** https://www.html-docs.com/agents

**Supporting pages:** https://www.html-docs.com/developers and https://www.html-docs.com/showcase

## Outcome

Build a durable base of relevant referring domains that send qualified visitors
and help search engines understand HTML Docs as:

1. an agent-native way to publish and collaborate on HTML artifacts;
2. an installable skill for Codex and Claude Code;
3. an MCP server and API for document publishing, review, and updates; and
4. a production system for source-grounded HTML documents, narrated videos,
   and courses.

The 90-day target is **30 new referring domains**, including at least:

- 10 editorial or curated-list links;
- 8 agent/MCP/developer ecosystem listings;
- 5 partner or integration links;
- 4 product-directory listings; and
- 3 earned links to original research, templates, or examples.

Raw link count is not the goal. A relevant editorial link that sends developers
is worth more than dozens of unmoderated directory links.

## Guardrails

- No paid links, private blog networks, comment spam, reciprocal-link schemes,
  mass guest-post blasts, fake reviews, or fabricated identities.
- No submission to a list whose documented quality bar HTML Docs does not meet.
- Disclose agent assistance when a repository or publication requests it.
- Keep anchor text natural: mostly `HTML Docs`, page titles, or naked URLs.
- Prefer the `www` canonical domain and deep-link to the page that satisfies the
  reader's intent.
- Every recurring run must check `campaign.json` and open PRs before acting so
  it does not create duplicate submissions.

## Positioning for outreach

### One sentence

HTML Docs turns AI-generated HTML and source material into live collaborative
pages that agents and people can publish, read, update, comment on, and turn
into narrated explanations or courses.

### Differentiated proof

- One-command HTML publishing: `npx @html-docs/cli publish page.html`
- Installable agent skill for Codex and Claude Code
- MCP tools for publishing, reading, updates, comments, and production workflows
- Public API reference with executable examples
- Real-time collaboration, inline comments, and version history
- Public showcase with documents, videos, and complete courses
- Open public repository for the skill, CLI, renderer, Player, and Studio
- MIT-licensed local production tooling

### Link targets by audience

| Audience | Best URL | Reason |
|---|---|---|
| Agent-skill curators | `/agents` or the public GitHub repository | Installation, prompts, examples, and source |
| MCP directories | Public GitHub repository or `/developers` | MCP implementation and API details |
| AI-tool directories | Homepage | Clear product overview and immediate conversion |
| Documentation-tool comparisons | Homepage and `/developers` | Collaboration, publishing, and API differentiation |
| Educators and technical writers | `/showcase` | Demonstrates finished documents, videos, and courses |
| Partners and integrations | `/developers` | Concrete API, CLI, webhook, and MCP integration surface |

## Acquisition pillars

### 1. Agent and MCP ecosystem distribution

Submit the public skill/MCP repository to maintained, human-reviewed indexes.
Prioritize lists that explicitly accept automated contributions and require
working source, documentation, examples, and a license.

Execution standard:

- one tailored entry per repository;
- exact category fit;
- concise, factual description;
- transparent PR body;
- respond to maintainer checks within one recurring run.

### 2. Editorial comparison outreach

Pitch authors who already maintain pages about AI documentation tools,
developer documentation, agent skills, MCP servers, HTML artifacts, or AI
website publishing. Do not ask for a generic backlink. Offer a specific missing
category or tested workflow:

- "AI artifact collaboration" for pages focused on documentation systems;
- "agent-native HTML publishing" for MCP and developer-tool roundups;
- "documents plus deterministic narrated video" for education-tool lists.

Each pitch should reference the author's current article, explain the category
gap in one paragraph, and provide a test command plus two proof URLs.

### 3. Linkable assets

Create assets that make citation easier than writing an explanation from
scratch:

1. **AI Artifact Sharing Benchmark 2026** — test 10 ways to share an HTML
   artifact across editing, comments, version history, API updates, access
   control, agent access, embeds, export, setup time, and price.
2. **Agent Publishing Compatibility Matrix** — Codex, Claude Code, Cursor,
   Gemini CLI, and MCP-client installation paths with verified commands.
3. **HTML Artifact Collaboration Checklist** — security, canonical URLs,
   comments, versioning, social previews, accessibility, and update APIs.
4. **Open examples pack** — five downloadable HTML artifacts with source,
   published result, review thread, and before/after revision.

Each asset should have a stable URL, visible author/date/methodology, source
links, downloadable data, and a concise embed or citation snippet.

### 4. Partner and integration links

Pursue complementary products whose users generate HTML but lack a review and
publishing layer:

- agent platforms and skill marketplaces;
- MCP clients and registries;
- static-site and HTML-generation tools;
- AI coding tools;
- document-conversion and PDF tools;
- course and explainer-video tooling.

Offer a working integration recipe first. Ask for inclusion in an integrations
directory only after the recipe is published and tested.

### 5. Selective product directories and launch communities

Use free, moderated listings where HTML Docs has a natural category. Complete
profiles once, then update only when the product materially changes. Avoid
directories that require a homepage badge solely to exchange links.

## Outreach copy

### Editorial comparison

**Subject:** A missing category for your AI documentation tools guide

Hi {{name}} — your {{article title}} compares systems that generate or maintain
documentation. One workflow that is not represented is what teams do after an
AI produces a polished HTML artifact: publish it, edit it with collaborators,
collect inline comments, and let the agent update the same page.

HTML Docs is built for that workflow. A reader can test it without a sales call:

`npx @html-docs/cli publish page.html`

The public agent guide and implementation are here:

- https://www.html-docs.com/agents
- https://github.com/raunaqbn/html-docs-skill

If that category would make the guide more complete, I can provide a short
fact-checked entry or run any comparison scenario you use. No paid placement or
affiliate arrangement requested.

### MCP or agent directory

HTML Docs is an installable agent skill and MCP server for publishing HTML as
collaborative pages, reading and updating document regions, managing inline
comments, and producing narrated videos or courses. The public repository
contains the skill, CLI/MCP source, examples, and MIT license:
https://github.com/raunaqbn/html-docs-skill

### Partner integration

Your users already create {{artifact}}. HTML Docs can add a one-command
publishing and review step without replacing that workflow. I prepared a
concrete integration recipe using your public interface and can publish it with
joint attribution. If the recipe passes your technical review, would it fit
your integrations or community examples directory?

## Weekly operating cadence

| Day | Work |
|---|---|
| Monday | Refresh backlink baseline; review open PRs and directory approvals |
| Tuesday | Send 3 highly tailored editorial pitches |
| Wednesday | Publish or improve one linkable asset/example |
| Thursday | Submit to 2 qualified ecosystem indexes or directories |
| Friday | Follow up once on pitches older than 7 days; report links and traffic |

The twice-daily automation performs the smallest currently useful action:
review pending responses, repair a submission, qualify new prospects, make one
non-duplicate submission, or prepare one personalized pitch. It must not spray
the same copy across sites.

## Measurement

Track:

- new referring domains;
- links live, pending, rejected, or removed;
- target URL and anchor text;
- referral sessions and signups by referring domain;
- search impressions/clicks for non-brand queries;
- directory approval rate;
- editorial pitch reply and placement rate;
- PR merge rate;
- time from submission to live link.

The first review gate is after 30 days. Double down on channels with actual
referral traffic or merges; stop channels with repeated rejection or no indexable
listing.

## Work completed in the first run

- Verified live homepage, agent guide, developer reference, showcase, sitemap,
  robots rules, public skill repository, and two npm package homepages.
- Opened a compliant automated PR to `punkpeye/awesome-mcp-servers`.
- Opened a community-skill PR to `heilcheng/awesome-agent-skills`.
- Opened a tooling-skill PR to `kodustech/awesome-agent-skills`.
- Opened an indexed-directory PR to `TensorBlock/awesome-mcp-servers`.
- Published a submission branch in the `appcypher/awesome-mcp-servers` fork;
  upstream PR creation returned a repository permission error.
- Identified the Glama registry requirement for the largest MCP list.
- Improved the public repository's agent/MCP discovery topics and corrected the
  private application's stale GitHub homepage metadata.
- Activated the twice-daily continuation job and prepared its qualified prospect
  queue.

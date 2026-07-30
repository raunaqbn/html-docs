# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

HTML Docs serves people and teams who need to turn static HTML or generated
artifacts into documents they can edit, review, share, publish, and collaborate
on. It also serves developers and AI agents that create or update those
documents programmatically.

## Product Purpose

HTML Docs makes HTML behave like a collaborative document instead of a fixed
page. Success means a user can bring in existing HTML, work on its meaningful
content with other people or agents, and publish or export the result without
rebuilding it in another editor.

## Positioning

The product preserves an imported document's HTML shell and styling while
splitting its content into independently editable regions. Human editing,
comments, suggestions, publishing, and agent/API operations all act on the same
document model.

## Operating Context

Users work in authenticated document, workspace, course, video, and publishing
flows. Public and shared document routes support review and distribution.
Developers use the API, CLI, MCP server, and agent skill. Internal operators use
the protected admin area to monitor product activity, users, enterprise leads,
and acquisition work.

## Capabilities and Constraints

- Imported HTML is parsed into a shell plus editable regions and rendered in an
  isolated Shadow DOM.
- Collaboration can run through Supabase Realtime or Liveblocks.
- Supabase provides authentication and persistence; Vercel hosts the web app.
- Documents may contain more than 1,000 regions, so region reads are paginated.
- Admin access is server-authorized through configured email or user ID
  allowlists.
- Backlink outreach must stay editorial, relevant, and non-deceptive. Paid link
  schemes, private blog networks, fabricated reviews, and mass spam are outside
  the product's acquisition practice.

## Brand Commitments

The product name is HTML Docs. Existing product language is direct, practical,
and oriented around editable HTML, collaboration, publishing, and agent access.
The current product identity uses paper, ink, and citron as its recognizable
interface system.

## Evidence on Hand

- The live product and its public agents, developers, showcase, and pricing
  pages.
- A public HTML Docs agent-skill and MCP repository.
- Published `@html-docs/cli` and `@html-docs/html-video` npm packages.
- Product activity, user, document, comment, suggestion, and page-view data in
  Supabase.
- A versioned backlink strategy and campaign tracker under
  `marketing/backlinks/`.
- No customer logos, testimonials, or traffic-lift claims are approved for use
  unless they already exist in the repository or are supplied later.

## Product Principles

1. Preserve the document people already have.
2. Give humans and agents one shared, inspectable artifact.
3. Make collaboration and publishing useful without hiding the underlying HTML.
4. Prefer credible, verifiable evidence over inflated product or marketing
   claims.
5. Keep operational surfaces clear enough to support decisive action.

## Accessibility & Inclusion

Product interfaces should preserve semantic HTML, visible keyboard focus,
responsive layouts, and readable contrast across light and dark themes.

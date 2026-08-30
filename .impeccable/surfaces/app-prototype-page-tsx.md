---
version: 1
slug: "app-prototype-page-tsx"
primary_target: "app/prototype/page.tsx"
related_targets: ["app/prototype/prototype.module.css","components/html-docs-logo.tsx"]
---

# HTML Docs research-note landing prototype

- **Scope:** Public, no-index `/prototype` landing page. This is an isolated alternate direction; it does not define or replace the production visual system in `DESIGN.md`.
- **Mode:** Persuade.
- **Audience and job:** People and teams building webpages with AI who need a durable place to organize, review, revise, and share the finished work. The page should make the product understandable before introducing the term “artifact.”
- **Primary action:** Open an HTML Docs drive. The secondary action connects an AI agent through the existing plugins flow.
- **Product story:** AI makes the webpage; HTML Docs keeps the page, review, and history together; the visitor opens a drive or connects an agent. Private-by-default creation is stated beside the first action and reinforced in the footer.
- **Thesis:** Present HTML Docs as an artifact index, not a SaaS dashboard. The artifact drive is the product proof: a ruled, clearly illustrative ledger of HTML pages, purposes, update times, and review states.
- **Direction:** A calm research-paper index on warm white paper. Black sans-serif carries the proposition, gray metadata explains the system, thin rules organize the page, monospace marks indexes and process, and the canonical citron terminal mark supplies the only accent. Controls are square and compact. Avoid cards, gradients, glass, logo walls, decorative imagery, and invented product screenshots.
- **Form:** Approved composition B, “index/catalog,” from `.impeccable/mocks/html-docs-research-note-directions.png`. Use a narrow, left-led reading column inside a 1100px page and ruled-ledger staging. A generative seed was intentionally omitted because the user brief pinned the visual direction.
- **First viewport:** Quiet 1100px header; left-aligned proposition; direct primary and secondary actions; private-by-default note; compact four-stage workflow. The artifact index begins at or immediately below the first viewport, depending on device height.
- **Narrative order:** Shared drive proposition → conversation-to-shared-work workflow → artifact drive → chat-versus-page comparison → what remains attached → supported AI tools and restrained proof → sourced testimonial → closing drive action.
- **Typography:** Inter for display and body text, JetBrains Mono for process and metadata, and Source Serif only for the testimonial. Hierarchy comes from scale, measure, weight, and whitespace—not decoration. Keep headline language familiar and reserve “artifact” for the CTA and drive section, after the concept is clear.
- **Interaction:** Links use a single opacity response and small directional-arrow movement. Keyboard focus is visibly outlined. Honor reduced-motion preferences. Do not introduce ornamental motion.
- **Responsive behavior:** Collapse the workflow into a vertical sequence, hide only the redundant ledger heading row, preserve artifact name and status, and reflow comparison, capability, closing, and footer layouts into one column. Keep the page free of horizontal overflow at narrow widths.
- **Content integrity:** Example drive rows must remain explicitly labeled illustrative. Supported tools and company references must link to real destinations. Testimonials must remain attributable to their source. Do not imply public agent-directory approval or invent product capabilities.
- **Memorable moment:** The ruled artifact ledger turns “shared drive for AI webpages” from an abstract claim into an immediately legible working model without resorting to a dashboard screenshot.
- **Boundary:** Changes to this surface should remain in `app/prototype/` unless an existing shared primitive is reused without altering its production appearance. Do not promote this visual world into `DESIGN.md` or `PRODUCT.md` without an explicit decision to replace the production landing page.

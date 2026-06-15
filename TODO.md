# html-docs TODO

## Editor bugs (iterative fixes on current architecture)
- [ ] **Google Docs export preview overflow** -- the "Ready for Google Docs" dialog preview iframe content overflows horizontally. The srcDoc inside the iframe needs max-width or overflow constraints so wide content (tables, cards with sidebars) doesn't create a horizontal scroll. See `components/document-viewer.tsx` around the `gdocsDialogOpen` dialog. (Reported June 3, 2026)
- [ ] **Enter on title edge cases** -- guards exist for empty head/tail and data-loss checks, but users still report occasional text loss on Enter in headings. Likely a caret extraction issue in `htmlBeforeCaret` when the heading has inline formatting. Need to add logging to `use-block-keymap.ts` to capture the exact failure scenario.
- [ ] **Cross-region selection reliability** -- multi-block delete is implemented, but contiguous selection across blocks may not work consistently in all browsers. Shadow DOM selection APIs vary; `shadowRoot.getSelection()` doesn't exist in some browsers (falls back to `window.getSelection()` which may not report shadow DOM selections accurately).

## Feature audit — June 2026 (research doc findings)

### Done (shipped to main)
- [x] **Design-system unification** (`82875fd`) — `redesignSourceWithOpenAI` now spreads the shared `DESIGN_SYSTEM` constant instead of duplicating instructions inline; `markdownToHtmlDoc` fallback CSS upgraded to the design-system baseline (warm bg, serif display, accent, wider max-width, mobile breakpoint).
- [x] **Zoom control was dead** (`819080c`) — `applyZoom` only set state; now the toolbar reports a unit scale via `onZoomChange` and the viewer applies a `transform: scale()` (with `transform-origin: top center` and a width counter-adjust) to the editor content wrapper.
- [x] **Google sharing tip hidden until link detected** (`819080c`) — the "set sharing to Anyone with link" tip now shows in link mode *before* a link is pasted (generic copy), and swaps to the tailored Docs/Slides version once a link is detected. Users were pasting links that couldn't be read because they set sharing too late.
- [x] **Docsmith icon low visibility when inactive** (`819080c`) — was `text-accent/60` monochrome; now a soft accent pill with full accent color + a "Docsmith" label on md+ screens so the flagship AI feature is discoverable.
- [x] **"Spinning up" transition too brief** (`819080c`) — post-import loading screen now holds ~1200ms (was 500ms) so it reads as an intentional transition rather than a flash.

### Deferred — needs a local dev run to land safely (no node_modules / build available in agent env)
- [ ] **Publish preview** — research suggests a preview-before-publish step. Real work: the `/site/<slug>` route doesn't exist until publish, so a preview must render the doc's HTML in a modal or view-mode tab rather than linking the live URL. Design decision + needs build verification. Don't ship a preview link that 404s.
- [ ] **Editor-internals bugs** (cursor jumping to start while typing; unreliable undo/redo with large pastes; cross-block bold not seamless; bullet inconsistency; H2→Normal heading revert; AI-pasted content hard to edit; Docsmith UI leftover after close; Clear-formatting (Tx) inconsistent; indentation not fully reversible; hyperlinks not interactive after insertion). These live in `packages/editor/` (shadow-DOM block editor) and are caret/selection-timing sensitive — high risk to touch blind. Need local repro + `use-block-keymap.ts` logging.

### Deferred — product/design decisions, not just code
- [ ] **Navigation consistency** — nav items change across Create/Convert/Slides; footer navbar differs between pages. Needs an information-architecture decision.
- [ ] **Homepage vs Create educational-content duplication** — consolidate or differentiate.
- [ ] **Dashboard rename vs open** — rename click can accidentally open the doc; needs clearer affordance.
- [ ] **Comment highlighting weaker than Google Docs** — stronger highlight treatment.
- [ ] **Share dialog permission clarity** — separate email-invite from link-sharing visually.
- [ ] **Notification bell purpose unclear** — it surfaces access-request notifications; add a tooltip/empty-state explainer.

### Verified already-handled (no action)
- Popup-blocker fallback on import already implemented (`window.open` + `router.push` fallback).

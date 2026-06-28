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

### Done — branch `fix/cursor-editing-overhaul` (June 2026)
- [x] **Publish preview** — added a "Preview" button in the publish popover that opens `/p/<id>` in a new tab. That route serves the SAME `getRenderedHtml(id)` the live `/site/<slug>` page does, gated to the owner, so it renders accurately and never 404s — works before publishing. No new route needed.
- [x] **Navigation consistency** — wired the shared `AppNav` into create/convert/slides/developers and the dashboard so every page shows the identical section set (previously Slides was missing on most pages, Create missing on Learn/Agents, etc.). `AppNav` now also carries the notification bell for signed-in users. Learn/Agents keep a humans-vs-agents sub-nav; Artifacts keeps its brand but gained Slides/Developers/Library links.
- [x] **Dashboard rename vs open** — library rows no longer rename on title click (`editOnClick={false}`); rename is pencil-icon only, and clicking the name opens the doc.
- [x] **Notification bell purpose unclear** — added explanatory subtext in the dropdown header ("Comments, replies, and access requests on your documents.").
- [x] **Zoom drift at 125–150%** — width-compensated zoom box is now centered (auto margins) so it scales about the pane center instead of drifting left.
- [x] **Toolbar edits no-op / get undone** — toolbar buttons stole focus from the contenteditable region so `execCommand` ran unfocused; `handleFormat` now re-focuses the region and the buttons don't steal focus.
- [x] **Cursor jumping to start while typing** — remote-sync `innerHTML` patch skips a region holding the live caret (cross-browser), composition is guarded, and comment-highlight refresh no longer re-renders marks in the focused region. (Also see PR #81 for arrow-nav + caret-authority fixes.)

### Deferred — needs a local dev run to land safely (no node_modules / build available in agent env)
- [ ] **Remaining editor-internals bugs** (unreliable undo/redo with large pastes; cross-block bold not seamless; bullet inconsistency; H2→Normal heading revert; AI-pasted content hard to edit; Docsmith UI leftover after close; Clear-formatting (Tx) inconsistent; indentation not fully reversible; hyperlinks not interactive after insertion). These live in `packages/editor/` (shadow-DOM block editor) and are caret/selection-timing sensitive — high risk to touch blind. Need local repro + `use-block-keymap.ts` logging.

### Deferred — product/design decisions, not just code
- [ ] **Homepage vs Create educational-content duplication** — nav is now consistent, but the homepage still presents creation options that overlap with the Create section's content. Consolidate or differentiate the page *content* (IA decision).
- [ ] **Comment highlighting weaker than Google Docs** — stronger highlight treatment.
- [ ] **Share dialog permission clarity** — separate email-invite from link-sharing visually.

### Verified already-handled (no action)
- Popup-blocker fallback on import already implemented (`window.open` + `router.push` fallback).

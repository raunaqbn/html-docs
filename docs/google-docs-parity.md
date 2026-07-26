# Google Docs parity for HTML Docs

HTML Docs has two editing engines:

- **Docs editor (`structured`)** — the Google Docs-like, schema-first editor. This is the parity target.
- **Notion-style editor (`regions`)** — the flexible block editor used by imported HTML and legacy blank documents. Shared controls are added here when they can persist safely without weakening arbitrary HTML support.

Status: **✓ shipped**, **◐ partial/foundation exists**, **○ backlog**.

## 1. Everyday writing and formatting

| Capability | Docs editor | Notion-style | Notes |
| --- | --- | --- | --- |
| Paragraphs and H1–H3 | ✓ | ✓ | Selection-aware block picker |
| Bold, italic, underline, strike | ✓ | ✓ | Collaborative undo |
| Font family and font size | ✓ | ✓ | System-safe font library |
| Text color and highlight | ✓ | ✓ | Exported as deterministic inline styles |
| Left, center, right, justify | ✓ | ✓ | Persists in the document model/shell |
| Line spacing | ✓ | ✓ | Default, single, 1.15, 1.5, double |
| Increase/decrease indent | ✓ | ✓ | Semantic list nesting; bounded paragraph indent |
| Bulleted and numbered lists | ✓ | ✓ | Nested lists supported |
| Quotes, code blocks, callouts | ✓ | ✓ | Structured callouts remain model-safe |
| Links and automatic link detection | ✓ | ✓ | Safe protocols only |
| Clear formatting | ✓ | ✓ | Keeps document content intact |
| Undo and redo | ✓ | ✓ | Structured mode uses the collaborative Yjs history |
| Slash commands | ✓ | ✓ | Arrow navigation and Enter selection |
| Browser spellcheck/autocorrect | ✓ | ◐ | Native browser support; custom dictionary is backlog |
| Find and replace | ✓ | ○ | Next/previous, replace, replace all |
| Word and character count | ✓ | ○ | Live status bar in Docs mode |
| Paint format | ○ | ○ | Copy a formatting bundle and apply it elsewhere |
| Subscript and superscript | ○ | ○ | Needed for academic/scientific writing |
| Equations and special characters | ○ | ○ | Add a safe math node, not executable HTML |

## 2. Page and document layout

| Capability | Status | Notes |
| --- | --- | --- |
| Page-like canvas and zoom | ✓ | 50–200%, editor-only visual zoom |
| Document themes and design tokens | ✓ | Preserved through AI proposals and export |
| Paper size, orientation, and margins | ○ | Add A4/Letter/Legal presets and print CSS |
| Page breaks and section breaks | ○ | Requires model nodes and serializer support |
| Headers, footers, and page numbers | ○ | Must work in PDF/print and presentation |
| Multi-column sections | ○ | Model-safe section layout |
| Rulers, tab stops, and hanging indents | ○ | Higher fidelity editorial layout |
| Paragraph spacing before/after | ○ | Separate from line spacing |
| Keep-with-next and widow/orphan controls | ○ | Important for long-form publishing |

## 3. Insert and rich content

| Capability | Status | Notes |
| --- | --- | --- |
| Tables | ✓ | Insert, row/column add/delete, merge/split, delete table |
| Images | ✓ | URL/base64 insertion and deterministic export |
| Video and embeds | ✓ | Safe structured atoms |
| Sandboxed HTML/SVG | ✓ | Source/preview; scripts unsupported |
| Dividers | ✓ | |
| File attachments | ◐ | Product storage exists; structured attachment node is backlog |
| Image upload, crop, resize, wrap, alt text | ◐ | Basic images ship; full editing controls are backlog |
| Table cell color, borders, alignment, sizing | ○ | Core table editing now ships |
| Charts linked to data | ○ | Prefer a structured chart spec over arbitrary script |
| Drawings/diagrams | ○ | Could reuse SVG or a dedicated diagram node |
| Footnotes | ○ | Needs print/export-aware numbering |
| Table of contents | ○ | Can derive from stable heading IDs |
| Bookmarks and cross-references | ○ | Stable node IDs make this feasible |
| Smart chips (people, dates, files) | ○ | Requires workspace-aware entity nodes |

## 4. Navigation and review

| Capability | Status | Notes |
| --- | --- | --- |
| Document outline | ✓ | Derived from structured headings |
| Multi-tab documents | ✓ | Tabs inherit engine, theme, and permissions |
| Comments, replies, reactions, highlights | ✓ | Structured anchors move with edits |
| Detached comment handling | ✓ | Deleted ranges remain visible as detached threads |
| Version history and restore | ✓ | Structured restore is a collaborative transaction |
| Suggesting/track-changes mode for humans | ○ | AI proposals are safe transactions; human suggestion mode is separate |
| Compare versions / redline | ○ | Use stable IDs plus structured diff |
| Named bookmarks and links to a block | ○ | Stable IDs already exist |
| Dictionary, personal dictionary, grammar UI | ○ | Browser spellcheck is the initial baseline |

## 5. Collaboration and sharing

| Capability | Status | Notes |
| --- | --- | --- |
| Realtime editing through Supabase/Yjs | ✓ | No Liveblocks dependency |
| Presence and collaborator cursors | ✓ | Root and child tabs share permissions |
| Owner, editor, commenter, viewer roles | ✓ | Enforced for editor and realtime topics |
| Public and private sharing | ✓ | Anonymous access never receives blanket write |
| Comments and mentions | ◐ | Comments ship; richer notification/assignment flows can expand |
| Offline editing and reconnect queue | ◐ | Local Yjs updates queue; full offline product UX is backlog |
| Approval workflows and document locking | ○ | Needed for formal review/publishing teams |

## 6. File operations and publishing

| Capability | Status | Notes |
| --- | --- | --- |
| Autosave and durable projection | ✓ | Supabase projection plus current-state refresh |
| Publish to web | ✓ | Forces a fresh structured projection |
| Standalone HTML, Markdown, and plain text | ✓ | Deterministic serializers |
| PDF/print and presentation | ✓ | Structured compiler path |
| Google Docs-compatible HTML export | ✓ | Existing export surface branches by engine |
| DOCX import/export fidelity | ◐ | Import pipeline exists; structured fidelity needs continued coverage |
| Template gallery | ◐ | Product templates exist; structured presets can expand |
| Document properties/metadata | ○ | Author, description, language, canonical URL |

## 7. Accessibility, keyboard, and mobile

| Capability | Status | Notes |
| --- | --- | --- |
| Semantic document model | ✓ | Headings, lists, tables, links, and labels |
| Keyboard formatting and slash navigation | ✓ | Includes Mod-F find and standard mark shortcuts |
| Responsive compact toolbar | ✓ | Same labeled visual system as the Notion-style editor |
| Screen-reader command announcements | ○ | Add live-region announcements for formatting state |
| Complete keyboard access to every toolbar menu | ◐ | Radix menus ship; editor-wide audit remains |
| Mobile selection toolbar and touch handles | ○ | Current toolbar scrolls/compacts on mobile |
| Document language and RTL direction | ○ | Needed for international writing parity |

## 8. AI-native capabilities beyond Google Docs

| Capability | Status | Notes |
| --- | --- | --- |
| Semantic Docsmith context with stable node IDs | ✓ | No arbitrary DOM guessing |
| Previewed AI proposals | ✓ | Text, block, and theme changes |
| Conflict checks and granular acceptance | ✓ | Targets are revalidated before apply |
| One-step undo for accepted AI edits | ✓ | Uses the same collaborative history |
| Direct model write access | Intentionally disabled | Human remains in control |

## Delivery order for the remaining gaps

1. **Editorial fidelity:** page breaks, margins/paper size, headers/footers, page numbers, paragraph spacing.
2. **Review fidelity:** human suggesting mode, redlines, compare versions, assignments/approvals.
3. **Rich document fidelity:** image controls, table styling, footnotes, TOC, equations, bookmarks.
4. **International and accessibility:** RTL, document language, screen-reader announcements, mobile selection UX.
5. **Enterprise workflow:** offline-first UX, locking, approval states, metadata, policy controls.

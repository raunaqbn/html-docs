# Notion-style editor audit

Audit date: 2026-07-26

Scope: HTML-Docs’ legacy shell + `editable_regions` Notion-style editor. The
structured ProseMirror/Yjs editor and database products are called out where
they affect the comparison, but they are not treated as the same editing
engine.

Reference behavior was checked against Notion’s current official documentation:

- [Keyboard shortcuts and Markdown commands](https://www.notion.com/help/keyboard-shortcuts)
- [Writing and editing basics](https://www.notion.com/en-gb/help/guides/writing-and-editing-basics)
- [Customize and style content](https://www.notion.com/help/customize-and-style-your-content)
- [Comments, mentions, and reminders](https://www.notion.com/help/comments-mentions-and-reminders)
- [Back up and export data](https://www.notion.com/help/back-up-your-data)

## Executive assessment

Before this audit, HTML-Docs already had a credible block editor: slash
commands, common prose blocks, drag/reorder controls, inline formatting,
comments, history, sharing, publishing, exporting, live region sync, and a
strong Shadow DOM renderer. The largest weakness was not block count. It was
that the persistence model could acknowledge writes out of order, silently
lose a debounced edit on teardown, and partially apply structural mutations.

This pass therefore prioritized correctness at the persistence boundary, then
filled the highest-frequency Notion interaction gaps:

1. Serialized, retrying region saves with an explicit save state.
2. Durable local drafts and crash/offline recovery.
3. Atomic shell + region-row structural mutations with compare-and-swap.
4. Exact absolute indentation persistence.
5. Backspace merge with caret restoration at the visible-text join.
6. Markdown opening shortcuts.
7. Sanitized rich paste and link-on-selection paste.
8. Notion-style page font, small-text, full-width, and lock controls.
9. Block text/background colors.
10. Table row growth from the final cell.
11. Owner/admin authorization on the hot region-write path.

The result is substantially closer to Notion for ordinary page writing. It is
not honest to call it complete Notion parity: Notion’s nested block tree,
same-block CRDT, columns, subpages, mentions, backlinks, databases, and mature
permissions are product-level systems rather than missing menu items.

## Feature-by-feature matrix

Legend:

- **Complete** — present and aligned closely enough for this engine.
- **Improved** — existed, but this audit materially closed behavior/reliability gaps.
- **Partial** — useful implementation exists but Notion supports a deeper model.
- **Missing** — not implemented in this editor.
- **Separate** — exists elsewhere in HTML-Docs or is a separate product surface.

### Page experience

| Capability | HTML-Docs status | Audit result / gap |
| --- | --- | --- |
| Page title | Complete | Editable title, view/edit behavior, save flow. It lives in app chrome rather than as the first canvas block. |
| Page icon / emoji | Missing | No per-page icon field or canvas affordance. |
| Cover image | Missing | No cover upload/reposition/remove flow. |
| Default / serif / mono page font | Improved | Added persistent page font options in Settings. |
| Small text | Improved | Added persistent page setting. |
| Full width | Improved | Added persistent page setting with responsive margins. |
| Lock page | Improved | Added persistent lock; content and toolbar become read-only while Settings remains available to unlock. |
| Page discussion | Partial | Region comments are stronger than a single page discussion, but there is no separate page-level thread entry point. |
| Page analytics | Complete | Owner-facing document view stats exist. |
| Customize back/side navigation | Partial | Left outline/tabs panel exists; no Notion workspace tree. |

### Block creation and transformation

| Capability | HTML-Docs status | Audit result / gap |
| --- | --- | --- |
| Paragraph, H1–H3 | Complete | Slash, toolbar, shortcuts, Enter behavior. |
| Bulleted / numbered lists | Improved | Existing list blocks; exact persisted Tab level and Markdown transforms added. |
| To-do | Improved | Checkbox persistence, empty-Enter exit, Tab indent, Markdown transform. |
| Quote | Improved | Existing block plus Notion’s opening `"` shortcut. |
| Divider | Improved | Existing insert-only block plus `---` shortcut and trailing focus paragraph. |
| Callout | Complete | Existing styled callout block. Fixed icon only; no icon/color customization inside the callout. |
| Code block | Improved | Existing code block; triple-backtick transform; blank-line exit now uses one atomic mutation. |
| Image | Complete | URL, file picker, paste/drop, optimistic preview, upload replacement, resize/delete hooks. |
| Video | Partial | Atomic video block exists; media management is less extensive than Notion. |
| Web embed | Partial | URL embed exists; provider-specific previews/bookmarks are absent. |
| Simple table | Improved | Editable header/body cells and Tab navigation existed; final-cell Tab now appends and focuses a new row. |
| File / PDF / audio block | Missing | Document-level PDF import/view exists, but these are not page blocks. |
| Bookmark preview | Missing | Plain links/linkification exist, not rich bookmark cards. |
| Table of contents block | Missing | Outline panel exists, but no embeddable TOC block. |
| Equation block / inline equation | Missing | No KaTeX/equation block type. |
| Toggle block / toggle heading | Missing | Requires a block with editable summary and nested children. |
| Columns | Missing | Current shell supports sibling order, not a general nested layout tree. |
| Subpage block | Missing | Documents do not nest as page blocks. |
| Synced block | Missing | No cross-document block identity/sync model. |
| Template button | Missing | No reusable block-template insertion system. |
| Breadcrumb block | Missing | No page hierarchy to derive it from. |
| Raw HTML / SVG | Complete | HTML-Docs-specific capability beyond normal Notion pages; atomic and sanitized. |

### Writing and keyboard behavior

| Capability | HTML-Docs status | Audit result / gap |
| --- | --- | --- |
| Slash menu with filtering | Complete | Broad common-block menu, fuzzy filtering, keyboard navigation. |
| Markdown block shortcuts | Improved | Added headings, bullet/numbered list, to-do, quote, code, divider. Exact opening marker only. |
| Enter splits a block | Improved | Existing optimistic split retained; save-queue handoff now prevents an older full-block save from overwriting the split head. |
| Shift+Enter soft break | Complete | Native soft break is preserved. |
| Backspace empty block | Improved | Existing delete/focus behavior now hands pending saves safely to the structural delete. |
| Backspace at block start | Improved | Added merge into previous compatible block, cross-list-boundary handling, and formatting-aware caret offset. |
| Empty list/quote/todo Enter exit | Improved | Existing optimistic conversion now drains/cancels stale row saves before the shell mutation. |
| Blank code-line Enter exit | Improved | Replaced separate row update + insert with an atomic action. |
| Tab / Shift+Tab | Improved | Optimistic visual response remains; final absolute level is persisted once instead of guessing the last direction. |
| Arrow navigation between blocks | Complete | Visual-line edge detection and horizontal caret preservation. |
| Drag reorder | Partial | Robust within one parent/section. Cross-container reparenting and Notion-style deep nesting are absent. |
| Duplicate / move / delete menu | Complete | Menu and keyboard operations; duplicate now drains current text first. |
| Multi-block selection/actions | Partial | Multi-block deletion and some conversion support; no Notion-style full block-selection model for every command. |
| Copy link to block | Missing | Region keys exist, but stable public anchors and copy-link UI are absent. |
| Move to another page | Missing | No page-tree move destination UI. |

### Inline formatting and content paste

| Capability | HTML-Docs status | Audit result / gap |
| --- | --- | --- |
| Bold, italic, underline, strike | Complete | Toolbar and standard keyboard shortcuts. |
| Inline code | Complete | Toolbar/semantic markup. |
| Link / unlink | Improved | Existing link tools and URL linkification; pasting a safe URL over a selection now creates a link. |
| Text color / highlight | Complete | Selection-level toolbar colors existed. |
| Block color | Improved | Added Notion-style text/background palettes to the block menu. |
| Alignment / line height / indent | Improved | Existing toolbar; server now allowlists properties and values instead of accepting arbitrary CSS. |
| Rich HTML paste | Improved | Rebuilt through a semantic allowlist; scripts, event handlers, unsafe URLs, vendor attributes, and invalid nested block wrappers are removed. |
| Paste multiple blocks as blocks | Partial | Semantic inline formatting and line boundaries survive, but one region remains one block. True multi-block paste requires a structural paste transaction. |
| Mentions of people/pages/dates | Missing | Comments have authors, but page content has no mention node/chip model. |
| Reminders | Missing | No date/reminder scheduling attached to inline content. |
| Inline comments | Complete | Selected-text comments, highlights, threaded UI, focus/scroll behavior. |
| Suggest edits | Missing | Old non-functional UI is intentionally removed; a real proposal/accept/reject model remains to build. |

### Collaboration, permissions, and recovery

| Capability | HTML-Docs status | Audit result / gap |
| --- | --- | --- |
| Live updates | Partial | Supabase row fan-out or Liveblocks. Different blocks collaborate well; simultaneous edits inside the same region are still last-writer-wins, not character-level CRDT. |
| Presence / cursors / avatars | Partial | Available with Liveblocks; intentionally limited in the default Supabase region backend. |
| Comments | Complete | Threaded comments and anchored highlights. |
| Share / publish / public view | Complete | Share dialog, public routes, publishing, tokens, saved shared docs. |
| Fine-grained Notion roles | Partial | Owner/shared/admin paths exist, but no mature workspace/teamspace/group role matrix. |
| Region-write authorization | Improved | Hot saves now explicitly verify owner/admin access even when RLS is disabled. |
| Save state | Improved | Header shows Saved, Saving, delayed/retry, and offline/draft-safe states. |
| Ordered saves | Improved | Only one write per region can be in flight; the newest queued value follows it. |
| Retry | Improved | Bounded exponential retry, online retry, manual retry. |
| Offline/crash draft | Improved | Local draft stored before debounce; recovered on the next visit; acknowledgements only clear the newest matching draft. |
| Structural atomicity | Improved | SQL RPC commits shell CAS + row updates/inserts/deletes in one transaction. Legacy fallback is explicit and logged during rollout. |
| Concurrent structural edits | Improved | Compare-and-swap rejects a stale shell rather than silently overwriting it. The UI refetches on failure. |
| Character-level conflict merge | Missing | Requires revision-aware saves or moving this editor to the structured Yjs engine. |
| Undo / redo | Partial | Native character undo plus structural snapshot undo. Not a single shared cross-client history. |
| Version history | Complete | Version panel and snapshot restore; restore has an atomic RPC path. |

### Navigation, import, export, and accessibility

| Capability | HTML-Docs status | Audit result / gap |
| --- | --- | --- |
| Outline | Complete | Heading-derived left panel. |
| Workspace search / quick find | Missing | Document dashboard/search is separate; no Notion Quick Find in the editor. |
| Backlinks / linked references | Missing | No page relation graph. |
| Import HTML / Docs / Slides / PDF | Complete | Broader fidelity-focused import surface than Notion-style page editing alone. |
| Export HTML / Markdown / PDF / Google Docs | Complete | Strong export surface. |
| Responsive/mobile editing | Partial | Responsive chrome/drawers exist; complex block controls and table editing need dedicated touch E2E coverage. |
| Keyboard accessibility | Improved | Menus, block keyboard behavior, table cells, save retry, and lock semantics. |
| Screen reader semantics | Partial | Semantic HTML and table cell roles; contenteditable announcements, drag instructions, and comment anchors need a dedicated audit. |

## Reliability architecture after this pass

### Text-edit invariant

For each region, there is at most one network write in flight. A write captures
one content value. If the user types during that request, the queue waits for
the acknowledgement and sends the latest content next. An older response can
therefore never finish after a newer request from the same client.

Every queued value is also written to local storage before the debounce. It is
removed only when the acknowledged content is still the newest pending value.
Reloading after a crash or offline close restores the draft into the render
path and queues it for persistence.

### Structural invariant

A structural operation computes:

- the expected old shell;
- the new shell;
- region rows to update;
- region rows to insert;
- region keys to delete.

`apply_region_mutation` compares the stored shell to the expected old shell and
applies every effect in one PostgreSQL transaction. A stale shell returns
`false`; no partial row/shell state is committed. Snapshot restore uses the same
compare-and-swap principle.

The client explicitly hands region-save ownership to structural operations.
Pending debounced values are either drained first or discarded only when the
atomic operation already carries their exact live content. This closes races
for split, merge, slash conversion, Markdown conversion, list/code exit,
duplicate, and delete.

### Remaining fundamental boundary

The legacy region engine syncs whole HTML strings per block. Two people typing
inside the same paragraph at the same time can still overwrite one another.
There are only two durable solutions:

1. add server revisions plus an explicit conflict UI/merge policy for region
   HTML; or
2. migrate Notion-style pages to the existing structured Yjs engine, preserving
   block identity and rendering while making character edits CRDT operations.

The second option gives the closest Notion collaboration semantics and avoids
inventing an HTML-string merge algorithm.

## Implementation plan and disposition

### Phase 0 — data-loss prevention

- [x] Serialized per-region save queue.
- [x] Retry/backoff and user-visible status.
- [x] Local draft recovery.
- [x] Correct acknowledgement semantics for newer queued drafts.
- [x] Flush/handoff around structural edits.
- [x] Atomic structural and restore database functions.
- [x] Shell compare-and-swap conflict rejection.
- [x] Explicit region-write owner/admin authorization.
- [ ] Character-level CRDT or revision conflict UI.

### Phase 1 — daily Notion writing behavior

- [x] Markdown block shortcuts.
- [x] Backspace merge.
- [x] Exact persisted indentation.
- [x] Atomic code/list exit.
- [x] Safe rich paste and paste-over-selection links.
- [x] Block text/background colors.
- [x] Page font, small text, full width, lock.
- [x] Final-cell Tab appends a table row.
- [ ] Structural multi-block paste.
- [ ] Toggle blocks and true nested child blocks.
- [ ] Columns.

### Phase 2 — page system parity

- [ ] Page icon and cover.
- [ ] Subpages and workspace tree.
- [ ] Mentions, dates, reminders, backlinks.
- [ ] File/audio/bookmark/equation/TOC blocks.
- [ ] Synced blocks and templates.
- [ ] Full block-selection model and copy-link-to-block.

### Phase 3 — collaboration and workspace product

- [ ] Move legacy Notion pages to Yjs or add revision conflict handling.
- [ ] Fine-grained roles, groups, guest policies, and RLS rollout.
- [ ] Suggestion accept/reject workflow.
- [ ] Quick Find and page graph.
- [ ] Database views, properties, filters, formulas, relations, rollups, and automations.

## Verification checklist

Automated:

- Shared editor TypeScript check.
- Mutation/runtime/structured unit suite.
- Save ordering, retry, flush-drain, and discard tests.
- Draft expiry/acknowledgement tests.
- Clipboard sanitizer and unsafe URL tests.
- Markdown marker tests.
- Merge, caret-offset, cross-list, absolute-indent tests.
- Root lint/typecheck/build with unrelated baseline failures recorded separately.

Browser:

- Create/open a Notion-style blank document.
- Type rapidly, blur, reload, and confirm content.
- Simulate failed/offline save and confirm status/draft recovery.
- `# `, `- `, `[ ] `, triple-backtick, and `--- ` transforms.
- Enter split and Backspace merge across paragraph/list boundaries.
- Repeated Tab/Shift+Tab followed by reload.
- Safe formatted paste; script/event/unsafe-link rejection.
- Page font/small/full/lock and unlock.
- Block text/background color.
- Table Tab through final cell, append row, type, reload.
- Comment, version restore, share/publish/export smoke checks.

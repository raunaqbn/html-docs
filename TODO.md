# html-docs TODO

## Editor bugs (iterative fixes on current architecture)
- [ ] **Google Docs export preview overflow** -- the "Ready for Google Docs" dialog preview iframe content overflows horizontally. The srcDoc inside the iframe needs max-width or overflow constraints so wide content (tables, cards with sidebars) doesn't create a horizontal scroll. See `components/document-viewer.tsx` around the `gdocsDialogOpen` dialog. (Reported June 3, 2026)
- [ ] **Enter on title edge cases** -- guards exist for empty head/tail and data-loss checks, but users still report occasional text loss on Enter in headings. Likely a caret extraction issue in `htmlBeforeCaret` when the heading has inline formatting. Need to add logging to `use-block-keymap.ts` to capture the exact failure scenario.
- [ ] **Cross-region selection reliability** -- multi-block delete is implemented, but contiguous selection across blocks may not work consistently in all browsers. Shadow DOM selection APIs vary; `shadowRoot.getSelection()` doesn't exist in some browsers (falls back to `window.getSelection()` which may not report shadow DOM selections accurately).

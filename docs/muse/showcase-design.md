# Muse collaboration showcase

Mode: Persuade, extending the existing HTML Docs paper, ink, and citron system.

Thesis: the value of an AI artifact grows through specific human review. Show
one concrete draft → comment → revision story at a time, with a reusable file
and prompts immediately below it.

Composition: a compact product introduction and setup action, followed by an
interactive review story. Three scenario selectors change the artifact and its
feedback together. The artifact is the dominant surface; feedback sits beside
it on wide screens and below it on narrow screens. The page inherits existing
navigation, buttons, tokens, and footer.

Structure exploration: artifact exhibit; side-by-side comparison; review story;
example library; prompt workbench. Selected structure: review story (candidate
3; surface seed 3a16a20b). No replacement brand world.

All examples, reviewer roles, and comments are fictional. The before/after
control changes local example content only. No live Muse generation or actual
collaborative edits are claimed. Meta submission is under review.

Validation: manually exercised scenario switching, revision toggles, prompt
copying, standalone example rendering, and narrow layout. Changed files pass
ESLint. Repo-wide TypeScript errors remain in unrelated files.

Regenerate downloadable files with:
`node --import tsx scripts/muse/build-examples.ts`.

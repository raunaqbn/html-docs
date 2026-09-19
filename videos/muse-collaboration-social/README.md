# Muse × HTML Docs social launch kit

30-second square, silent promo and 12-second teaser, two social images, and ready-to-post copy in TWEET.md. Official Muse icon appears as several contributors around one shared artifact.

## Deliverables
- `renders/muse-collaboration-30s.mp4`: full illustrative review workflow, 1080 × 1080, H.264, 30 fps.
- `renders/muse-collaboration-12s.mp4`: short teaser cut.
- `renders/several-muses.png`: main social artwork with three Muse marks.
- `renders/first-draft.png`: alternate conceptual social artwork.
- `snapshots/contact-sheet.jpg`: checked scene/cut proof sheet. Scenes 01 together, 02 review, 03 CTA.

## Rebuild
Run `npm run check` and `npm run render -- --quality delivery --fps 30 --output renders/muse-collaboration-30s.mp4` in this folder. HyperFrames is pinned to 0.8.51. Fonts and logos are local; GSAP is loaded from the pinned CDN URL in index.html.

The 12-second teaser combines seconds 5–9, 16–20 and 26–30 of the main video. Its three clips show the shared artifact, revised draft, and setup CTA.

## Claim boundaries
These are concept animations and an illustrative review workflow, not a live Muse screen recording. Multiple Muse marks are a metaphor for contributors, not a claim of automatic multi-agent orchestration. Custom connector setup is available; official directory review remains pending. No post has been published.

## Provenance
- Official Muse icon: https://muse.ai/images/favicon/app-squiggle.svg (copied from existing deployed repository asset).
- HTML Docs icon: repository `public/icon.svg`.
- Inter and JetBrains Mono: Google Fonts, downloaded from fonts.gstatic.com via official CSS endpoint.
- Product reference capture: https://www.html-docs.com/muse.
- Social illustrations: OpenAI ImageGen; several-muses image uses official Muse mark as reference, then was edited to ensure an opaque ivory background. Generated art can interpret mark edges; video uses the original SVG unchanged.
- Image concept: warm ivory editorial artwork, exact title “Several Muses. One shared artifact.” Three Muse marks surround one shared document with review annotations. Footer points to html-docs.com/muse with pending-review status.

## Verification
HyperFrames check: no runtime, layout or motion errors; all 34 contrast checks pass. Static warnings concern intentional repeated logo assets and Studio-editable IDs. Scene midpoints and both sides of cuts were visually inspected before encoding. MP4 properties verified with ffprobe after rendering.

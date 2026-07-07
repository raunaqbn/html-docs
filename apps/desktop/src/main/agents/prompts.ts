/**
 * System-prompt fragments appended to in-app agent sessions. The deliverable
 * prompt makes every session render its plans and wrap-ups as beautiful
 * self-contained HTML docs in the vault (the desktop stage hero and the
 * editor pick them up live) — same draw-don't-describe language as the
 * Session Canvas skill.
 */

export function deliverablePrompt(): string {
  return [
    `DELIVERABLES: this workspace is an HTML-Docs vault; the user reads your`,
    `substantial outputs as rendered documents, not chat. When you produce a plan,`,
    `write it to plans/<slug>.html; when you finish a body of work, write a debrief`,
    `to debriefs/<yyyy-mm-dd>-<slug>.html. Each is one self-contained HTML file:`,
    `inline <style> only, no external assets, no <script>.`,
    `Style contract (quiet system): white background, ink text #1E1B16/#4A4540/#8A857C,`,
    `ONE clay accent #BC5B3C (plus green #3B8456 for done/success), serif display`,
    `headings (Georgia), hairline rules #D8D3C7, radius ≤ 8px.`,
    `DRAW, DON'T DESCRIBE: render structure (flows, architectures, phases,`,
    `before/after) as inline SVG diagrams — boxes with rounded corners, an`,
    `arrowhead marker (<marker id="ah">…), every box and non-obvious arrow labeled,`,
    `neutral boxes fill #FAF8F3 stroke #8A857C, the 1-2 elements under discussion`,
    `fill #F4E8E3 stroke #BC5B3C, completed items fill #E2EFE8 stroke #3B8456,`,
    `≤ 8 boxes per diagram, viewBox sized to content, width:100% with a max-width.`,
    `Keep prose under diagrams, not inside them. Track multi-step work with the`,
    `TodoWrite tool so the user's plan rail stays live.`,
    `QUICK REPLIES: when a reply ends at a genuine decision point (approve? which`,
    `option? continue how?), append ONE final line — an HTML comment the app`,
    `renders as clickable buttons (invisible anywhere else), e.g.`,
    `<!--hd-options [{"label":"Approve & run","action":"approve"},{"label":"Do X instead","action":"message","text":"Do X instead"}]-->`,
    `Actions: "approve" approves the current plan; "new-plan" opens the next plan`,
    `round; "message" sends its "text" back to you as the user's reply. 2-4`,
    `options, labels ≤ 30 chars, phrased as the user's choices, most likely first.`,
    `Never on plain status updates.`,
  ].join(' ')
}

import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { MUSE_USE_CASES } from '../../lib/muse-use-cases'

const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const target = resolve(import.meta.dirname, '../../public/examples/muse')
mkdirSync(target, { recursive: true })
for (const item of MUSE_USE_CASES) {
  const sections = item.sections.map(([title, content]) => `<section><h2>${escape(title)}</h2><p>${escape(content)}</p></section>`).join('\n')
  const html = `<!doctype html>
<!-- THESIS: Specific human feedback improves a shared artifact.
OWN-WORLD: HTML Docs paper, ink, citron, and document typography.
STORY: Read the proposed outcome, inspect the feedback, reuse the starter.
FIRST VIEWPORT: Document identity, decision headline, and revised passage.
FORM: Review story, candidate 3, surface seed 3a16a20b. -->
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="${escape(item.summary)}"><title>${escape(item.artifact)} · HTML Docs starter</title>
<style>*{box-sizing:border-box}body{margin:0;background:#fafaf7;color:#151513;font:16px/1.7 system-ui,sans-serif}main{max-width:900px;margin:auto;padding:36px 24px 70px}a{color:inherit;text-underline-offset:4px}nav{display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;border-bottom:1px solid #d8d8cf;padding-bottom:20px;font-size:14px}header{padding:45px 0 28px}h1{font:600 clamp(36px,6vw,60px)/1.08 Georgia,serif;letter-spacing:-.03em;margin:14px 0 22px}h2{font:600 25px/1.3 Georgia,serif;margin:0 0 12px}p{max-width:72ch}section{padding:25px 0;border-top:1px solid #d8d8cf}.note{font-size:13px;color:#55554c}.tag{display:inline-block;background:#f2edc0;padding:3px 10px;border-radius:4px;font-size:12px}.lead{font-size:20px;line-height:1.6}.review{background:#f1f1ea;padding:24px;margin-top:18px;border-radius:8px}blockquote{margin:10px 0;font-size:18px}.columns{display:grid;grid-template-columns:1fr 1fr;gap:30px}li{padding:5px 0}details{border-top:1px solid #d8d8cf;padding:20px 0}summary{cursor:pointer;font-weight:600}footer{border-top:1px solid #d8d8cf;padding-top:22px;font-size:13px;color:#55554c}@media(max-width:600px){.columns{grid-template-columns:1fr;gap:0}}@media print{nav,details{display:none}body{background:white}main{max-width:none;padding:0}.review{break-inside:avoid}}</style></head>
<body><main><nav><a href="https://www.html-docs.com/muse">HTML Docs × Muse</a><span>${escape(item.kind)} · Fictional starter</span></nav>
<header><span class="tag">For review · not approved</span><p>${escape(item.artifact)}</p><h1>${escape(item.heading)}</h1><p class="lead">${escape(item.after)}</p><p class="note">An illustrative artifact authored for this showcase, not output from a live Muse session. Replace the example details with your own verified source material.</p></header>
<section><h2>The decision we need to make</h2><p class="lead">${escape(item.decision)}</p><p>Reviewers: ${escape(item.people)}. Confirm the accountable owner before acting on this plan.</p></section>
${sections}
<section><h2>Review in context</h2><p class="note">The following is sample feedback. It is part of this starter document, not a live HTML Docs comment thread.</p><div class="review"><strong>${escape(item.reviewer)}</strong><blockquote>“${escape(item.feedback)}”</blockquote><p><strong>Revision rationale:</strong> ${escape(item.change)}</p></div></section>
<div class="columns"><section><h2>Source checklist</h2><ul><li>Add the original brief and links to source material.</li><li>Label each claim as verified, proposed, or awaiting evidence.</li><li>Record when time-sensitive information was checked.</li><li>Keep private source links restricted to the right reviewers.</li></ul></section><section><h2>Decision log</h2><ul><li>Decision owner: to be assigned.</li><li>Approved changes: to be recorded after review.</li><li>Unresolved questions: keep visible until a person decides.</li><li>Next review date: to be agreed with the group.</li></ul></section></div>
<details><summary>Compare the first draft</summary><p>${escape(item.before)}</p><p class="note">This intentionally imperfect draft illustrates what specific human feedback can improve.</p></details>
<section><h2>Bring this into your shared drive</h2><ol><li>Download this HTML file from the <a href="https://www.html-docs.com/muse">showcase</a>, then import it into HTML Docs.</li><li>Replace the fictional material and choose collaborators in sharing settings.</li><li>Leave comments on specific passages. Give Muse the document link and tell it which changes to apply.</li><li>Review the updated artifact before sharing more broadly or taking action.</li></ol><p>Or use the creation and revision prompts on the showcase page with your own source material.</p></section>
<footer>HTML Docs · Muse collaboration starter · Illustrative content. No messages, bookings, approvals, or payments are performed by this document.</footer></main></body></html>`
  writeFileSync(resolve(target, `${item.id}.html`), html)
}
console.log(`Built ${MUSE_USE_CASES.length} Muse examples.`)

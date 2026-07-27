import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const lossDir = path.join(root, 'lossscope')
const controlDir = path.join(root, 'controlroadmap')
const deploymentPath = path.join(root, 'deployment.json')

fs.mkdirSync(lossDir, { recursive: true })
fs.mkdirSync(controlDir, { recursive: true })

let deploymentRecord = {}
if (fs.existsSync(deploymentPath)) {
  deploymentRecord = JSON.parse(fs.readFileSync(deploymentPath, 'utf8'))
}

const lossUrl = process.env.LOSSSCOPE_URL || deploymentRecord.lossscope?.production_url || 'Deployment pending'
const controlUrl = process.env.CONTROLROADMAP_URL || deploymentRecord.controlroadmap?.production_url || 'Deployment pending'

const sources = [
  {
    id: 'S01',
    title: 'FEMA — National Flood Insurance Program Claims Manual',
    url: 'https://www.fema.gov/sites/default/files/documents/fema_nfip_claims-manual_062025.pdf',
    authority: 'Federal Emergency Management Agency',
    use: 'Documentation, estimates, explanations, receipts, and repair evidence in property claims.',
  },
  {
    id: 'S02',
    title: 'NIST — Cybersecurity Framework 2.0',
    url: 'https://www.nist.gov/publications/nist-cybersecurity-framework-csf-20',
    authority: 'National Institute of Standards and Technology',
    use: 'The six Functions and outcome-oriented structure used by the ControlRoadmap prototype.',
  },
  {
    id: 'S03',
    title: 'NIST — CSF 2.0 Small Business Quick-Start Guide',
    url: 'https://www.nist.gov/itl/smallbusinesscyber/nist-cybersecurity-framework-0',
    authority: 'National Institute of Standards and Technology',
    use: 'Small-business cybersecurity risk-management context.',
  },
  {
    id: 'S04',
    title: 'Vercel — Deploying Projects from the CLI',
    url: 'https://vercel.com/docs/projects/deploy-from-cli',
    authority: 'Vercel',
    use: 'Production deployment and verification workflow.',
  },
]

const sharedReset = `
  *{box-sizing:border-box}
  html{scroll-behavior:smooth}
  body{margin:0}
  button,input,select,textarea{font:inherit}
  button{cursor:pointer}
  a{color:inherit}
  [hidden]{display:none!important}
  :focus-visible{outline:3px solid var(--focus);outline-offset:3px}
`

function lossScopeHtml() {
  const scopeItems = [
    { room: 'Kitchen', item: 'Cabinet detach & reset', contractor: 4280, carrier: 1800, delta: 2480, status: 'Disputed', evidence: 4, note: 'Continuous run; detach required for wall remediation.' },
    { room: 'Kitchen', item: 'Quartz countertop protection', contractor: 1320, carrier: 0, delta: 1320, status: 'Missing', evidence: 3, note: 'Protection and reset documented in mitigation photos.' },
    { room: 'Great room', item: 'Engineered flooring — continuous area', contractor: 8940, carrier: 5260, delta: 3680, status: 'Disputed', evidence: 7, note: 'No transition at kitchen threshold; matching material unavailable.' },
    { room: 'Hall', item: 'Baseboard profile match', contractor: 1640, carrier: 820, delta: 820, status: 'Disputed', evidence: 5, note: 'Profile continues through adjacent unaffected rooms.' },
    { room: 'Laundry', item: 'Appliance manipulation', contractor: 760, carrier: 0, delta: 760, status: 'Missing', evidence: 2, note: 'Washer and dryer moved for access and drying.' },
    { room: 'General', item: 'Content manipulation', contractor: 2280, carrier: 830, delta: 1450, status: 'Disputed', evidence: 6, note: 'Room-level inventory and labor log attached.' },
  ]

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="icon" href="data:,">
  <meta name="robots" content="noindex,nofollow">
  <meta name="description" content="LossScope interactive property-loss claim workspace prototype.">
  <title>LossScope — Property-loss claim workspace</title>
  <style>
    :root{
      --rust:#ad4429;--rust-dark:#6d2818;--ink:#261d19;--paper:#ece8df;--cream:#f8f6f0;
      --amber:#d99b26;--green:#35694b;--muted:#71645d;--line:rgba(38,29,25,.17);--focus:#0874b9;
      --display:"Avenir Next","Segoe UI",system-ui,sans-serif;
      --body:"Avenir Next","Segoe UI",system-ui,sans-serif;
    }
    ${sharedReset}
    body{min-height:100vh;color:var(--ink);font-family:var(--body);background:var(--paper)}
    .demo-banner{padding:7px 20px;background:var(--ink);color:var(--cream);font:750 10px/1.4 var(--body);text-align:center;letter-spacing:.09em;text-transform:uppercase}
    .topbar{height:68px;padding:0 26px;border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;background:rgba(248,246,240,.94);backdrop-filter:blur(12px);position:sticky;top:0;z-index:20}
    .wordmark{display:flex;align-items:center;gap:11px;font-family:var(--display);font-size:21px;font-weight:800;letter-spacing:-.02em;text-decoration:none}
    .mark{width:28px;height:28px;background:var(--rust);position:relative}
    .mark:before,.mark:after{content:"";position:absolute;background:var(--cream)}
    .mark:before{width:17px;height:3px;left:6px;top:9px}.mark:after{width:11px;height:3px;left:6px;top:17px}
    .top-actions{display:flex;align-items:center;gap:10px}.top-actions span{font-size:12px;color:var(--muted)}
    .btn{min-height:42px;border:1px solid var(--ink);background:transparent;color:var(--ink);padding:9px 14px;font-weight:750;transition:background-color .16s ease,color .16s ease,transform .08s ease}
    .btn.primary{background:var(--ink);color:var(--cream)}.btn.rust{background:var(--rust);border-color:var(--rust);color:#fff}
    .btn:hover{background:rgba(38,29,25,.07)}.btn.primary:hover{background:#44352e}.btn.rust:hover{background:#96371f}.btn:active{transform:translateY(1px)}
    .app{min-height:calc(100vh - 99px);display:grid;grid-template-columns:244px minmax(0,1fr)}
    aside{border-right:1px solid var(--line);background:var(--cream);padding:26px 18px;position:sticky;top:68px;height:calc(100vh - 68px);overflow:auto}
    .claim-label{font:700 10px ui-monospace,"SF Mono",monospace;color:var(--rust);letter-spacing:.12em;text-transform:uppercase}
    .claim-title{font:800 21px/1.15 var(--display);letter-spacing:-.025em;margin:9px 0}.claim-meta{font-size:12px;line-height:1.55;color:var(--muted)}
    .progress{height:5px;background:rgba(39,24,18,.12);margin:20px 0 8px}.progress i{display:block;height:100%;width:82%;background:var(--rust)}
    .progress-row{display:flex;justify-content:space-between;font-size:11px;color:var(--muted)}
    .nav{display:grid;gap:5px;margin-top:30px}.nav button{min-height:44px;border:1px solid transparent;background:transparent;text-align:left;padding:11px 12px;font-weight:700;color:var(--muted);transition:background-color .16s ease,color .16s ease}
    .nav button:hover{color:var(--ink);background:rgba(38,29,25,.045)}.nav button.active{color:var(--ink);background:rgba(173,68,41,.1);border-color:rgba(173,68,41,.2)}
    .privacy{margin-top:34px;padding:14px;border:1px solid var(--line);font-size:11px;color:var(--muted)}
    main{min-width:0;padding:34px clamp(20px,4vw,50px) 68px}
    .view{display:none}.view.active{display:block}
    .eyebrow{font:800 11px ui-monospace,"SF Mono",monospace;color:var(--rust);letter-spacing:.13em;text-transform:uppercase}
    h1,h2,h3{font-family:var(--display);letter-spacing:-.03em;line-height:1.08}h1{font-size:50px;max-width:780px;margin:10px 0 13px}h2{font-size:38px;margin:0}h3{font-size:20px;margin:0 0 10px}
    .lede{max-width:740px;font-size:17px;line-height:1.55;color:var(--muted);margin:0 0 26px}
    .hero-row{display:flex;justify-content:space-between;gap:24px;align-items:end;margin-bottom:28px}.hero-row .actions{display:flex;gap:9px;flex-wrap:wrap}
    .metrics{display:grid;grid-template-columns:1.15fr 1fr 1fr .9fr;border:1px solid var(--line);background:var(--cream)}
    .metric{padding:18px 20px;border-right:1px solid var(--line)}.metric:last-child{border:0}.metric b{font:800 30px/1 var(--display);letter-spacing:-.03em;display:block}.metric span{display:block;margin-top:7px;font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em}.metric.delta{background:rgba(173,68,41,.09)}
    .work-grid{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(300px,.8fr);gap:22px;margin-top:22px}
    .panel{border:1px solid var(--line);background:var(--cream);padding:22px;min-width:0}.panel.dark{background:var(--ink);color:var(--cream)}
    .panel-head{display:flex;align-items:start;justify-content:space-between;gap:20px;margin-bottom:18px}.panel-head p{font-size:12px;color:var(--muted);margin:3px 0 0}
    .damage-map svg{display:block;width:100%;height:auto}.room{cursor:pointer;transition:opacity .15s}.room:hover{opacity:.78}
    .room text{pointer-events:none}.legend{display:flex;gap:16px;flex-wrap:wrap;font-size:11px;color:var(--muted);margin-top:12px}.dot{width:9px;height:9px;display:inline-block;margin-right:6px}
    .activity{list-style:none;margin:0;padding:0}.activity li{display:grid;grid-template-columns:16px 1fr;gap:12px;padding:14px 0;border-bottom:1px solid rgba(251,245,235,.15)}.activity li:last-child{border:0}.activity i{width:9px;height:9px;margin-top:7px;background:var(--amber)}.activity b{display:block;font-size:13px}.activity span{font-size:12px;color:rgba(251,245,235,.68)}
    .toolbar{display:flex;gap:10px;justify-content:space-between;align-items:center;margin:24px 0 14px;flex-wrap:wrap}.filters{display:flex;gap:7px;flex-wrap:wrap}.chip{min-height:40px;border:1px solid var(--line);background:var(--cream);padding:8px 12px;font-size:12px;transition:background-color .16s ease,border-color .16s ease}.chip:hover{border-color:rgba(38,29,25,.38)}.chip.active{background:var(--rust);border-color:var(--rust);color:#fff}
    .table-wrap{overflow:auto;border:1px solid var(--line);background:rgba(251,245,235,.75)}table{width:100%;border-collapse:collapse;min-width:820px}th,td{text-align:left;padding:15px;border-bottom:1px solid var(--line);vertical-align:top}th{font:800 10px ui-monospace,"SF Mono",monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}td{font-size:13px}.money{font-family:ui-monospace,"SF Mono",monospace;text-align:right}.status{display:inline-block;padding:4px 7px;font:700 10px ui-monospace,monospace;text-transform:uppercase}.status.disputed{background:rgba(239,181,69,.25);color:#6c4b09}.status.missing{background:rgba(179,70,40,.14);color:var(--rust-dark)}.evidence-count{border:0;background:transparent;color:var(--rust);font-weight:800;text-decoration:underline}
    .evidence-grid{display:grid;grid-template-columns:repeat(12,1fr);gap:14px;margin-top:24px}.evidence-card{grid-column:span 4;min-height:190px;border:1px solid var(--line);background:var(--cream);padding:20px;display:flex;flex-direction:column}.evidence-card.wide{grid-column:span 8}.evidence-card .type{font:700 10px ui-monospace,monospace;color:var(--rust);letter-spacing:.1em;text-transform:uppercase}.evidence-card h3{margin-top:22px}.evidence-card p{font-size:13px;color:var(--muted)}.evidence-card footer{margin-top:auto;font-size:11px;color:var(--muted)}
    .dropzone{border:1px dashed rgba(173,68,41,.5);background:rgba(217,155,38,.07);padding:32px;text-align:center}.dropzone input{max-width:100%}
    .packet{display:grid;grid-template-columns:1fr 330px;gap:22px}.document{background:var(--cream);border:1px solid var(--line);padding:clamp(24px,5vw,52px)}.doc-head{border-bottom:1px solid var(--ink);padding-bottom:22px;margin-bottom:26px}.doc-head span{font:700 10px ui-monospace,monospace;letter-spacing:.12em}.doc-head h2{margin-top:10px}.doc-section{padding:22px 0;border-bottom:1px solid var(--line)}.doc-section:last-child{border:0}.doc-section p{color:var(--muted)}.packet-aside{display:grid;gap:14px;align-content:start}.check{padding:16px;border:1px solid var(--line);background:var(--cream)}.check b{display:block}.check span{font-size:12px;color:var(--muted)}
    .toast{position:fixed;right:24px;bottom:24px;max-width:360px;background:var(--ink);color:var(--cream);padding:16px 18px;box-shadow:0 20px 55px rgba(39,24,18,.28);z-index:50;transform:translateY(120px);opacity:0;transition:.25s}.toast.show{transform:none;opacity:1}
    @media(max-width:980px){.app{grid-template-columns:1fr}aside{position:static;height:auto;border-right:0;border-bottom:1px solid var(--line)}.nav{display:flex;overflow:auto}.nav button{white-space:nowrap}.privacy{display:none}.work-grid,.packet{grid-template-columns:1fr}.metrics{grid-template-columns:repeat(2,1fr)}.metric:nth-child(2){border-right:0}.metric:nth-child(-n+2){border-bottom:1px solid var(--line)}}
    @media(max-width:680px){.topbar{padding:0 14px}.top-actions span,.top-actions .btn:first-of-type{display:none}.top-actions .btn{min-height:40px;padding-inline:11px}.app main{padding:28px 14px 56px}.hero-row{display:block}.hero-row .actions{margin-top:18px}.hero-row .actions .btn{flex:1}.metrics{grid-template-columns:1fr 1fr}.metric{padding:15px}.metric b{font-size:23px}.evidence-card,.evidence-card.wide{grid-column:1/-1}.packet-aside{grid-template-columns:1fr}.topbar{height:62px}aside{padding:18px 12px}h1{font-size:36px}h2{font-size:30px}.lede{font-size:16px}.demo-banner{font-size:9px}}
    @media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
    @media print{.demo-banner,.topbar,aside,.hero-row .actions,.packet-aside,.toast{display:none!important}.app{display:block}main{padding:0}.view{display:none!important}#supplement{display:block!important}.document{border:0}}
  </style>
</head>
<body>
  <div class="demo-banner">Interactive prototype · fictional claim data · files remain in this browser session</div>
  <header class="topbar">
    <a class="wordmark" href="#overview"><span class="mark" aria-hidden="true"></span>LossScope</a>
    <div class="top-actions"><span>Claim LS-2407 · Cedar Ridge</span><button class="btn" data-action="share">Copy demo link</button><button class="btn rust" data-view-target="supplement">Build packet</button></div>
  </header>
  <div class="app">
    <aside>
      <div class="claim-label">Active claim</div>
      <div class="claim-title">Cedar Ridge<br>water loss</div>
      <div class="claim-meta">Loss date: July 8, 2026<br>Reviewer: Morgan Lee</div>
      <div class="progress"><i></i></div><div class="progress-row"><span>Evidence readiness</span><b>82%</b></div>
      <nav class="nav" aria-label="Claim workspace">
        <button class="active" data-view-target="overview">Overview</button>
        <button data-view-target="scope">Scope items <span aria-label="6 disputed items">(6)</span></button>
        <button data-view-target="evidence">Evidence <span id="evidence-nav-count">(27)</span></button>
        <button data-view-target="supplement">Supplement packet</button>
      </nav>
      <div class="privacy"><b>Prototype boundary</b><br>No insurer submission, estimating opinion, or claim representation occurs here. Production requires verified access controls and retention policy.</div>
    </aside>
    <main>
      <section class="view active" id="overview">
        <div class="hero-row">
          <div><div class="eyebrow">Claim command page / updated 18 minutes ago</div><h1>Make every disputed dollar explainable.</h1><p class="lede">A living layer above the estimate: scope differences, source evidence, homeowner context, and the next decision in one place.</p></div>
          <div class="actions"><button class="btn" data-view-target="evidence">Review evidence</button><button class="btn primary" data-view-target="scope">Open disputed scope</button></div>
        </div>
        <div class="metrics">
          <div class="metric"><b>$48,620</b><span>Contractor estimate</span></div>
          <div class="metric"><b>$38,110</b><span>Carrier estimate</span></div>
          <div class="metric delta"><b>$10,510</b><span>Open difference</span></div>
          <div class="metric"><b>6</b><span>Items need decision</span></div>
        </div>
        <div class="work-grid">
          <article class="panel damage-map">
            <div class="panel-head"><div><h3>Damage and dispute map</h3><p>Select a room to open its disputed scope items.</p></div><span class="eyebrow">Floor 01</span></div>
            <svg viewBox="0 0 720 410" role="img" aria-label="Floor plan with disputed kitchen, great room, hall, and laundry areas">
              <rect x="20" y="20" width="680" height="370" fill="#f8f0e4" stroke="#271812" stroke-width="3"/>
              <g class="room" data-room="Kitchen"><rect x="40" y="45" width="240" height="150" fill="#b34628" fill-opacity=".16" stroke="#b34628" stroke-width="3"/><text x="60" y="78" font-family="ui-monospace,monospace" font-size="15" fill="#271812">KITCHEN · 2 ITEMS</text><circle cx="246" cy="162" r="13" fill="#b34628"/><text x="246" y="167" text-anchor="middle" font-family="system-ui" font-size="12" fill="#fff">2</text></g>
              <g class="room" data-room="Great room"><rect x="280" y="45" width="390" height="230" fill="#efb545" fill-opacity=".18" stroke="#b34628" stroke-width="3"/><text x="305" y="78" font-family="ui-monospace,monospace" font-size="15" fill="#271812">GREAT ROOM · FLOORING</text><path d="M320 220 H620" stroke="#b34628" stroke-width="5" stroke-dasharray="9 8"/></g>
              <g class="room" data-room="Hall"><rect x="40" y="195" width="240" height="80" fill="#b34628" fill-opacity=".1" stroke="#b34628" stroke-width="3"/><text x="60" y="242" font-family="ui-monospace,monospace" font-size="14" fill="#271812">HALL · PROFILE MATCH</text></g>
              <g class="room" data-room="Laundry"><rect x="40" y="275" width="180" height="90" fill="#b34628" fill-opacity=".16" stroke="#b34628" stroke-width="3"/><text x="58" y="324" font-family="ui-monospace,monospace" font-size="14" fill="#271812">LAUNDRY</text></g>
              <rect x="220" y="275" width="450" height="90" fill="#35694b" fill-opacity=".08" stroke="#271812" stroke-opacity=".35"/><text x="245" y="324" font-family="ui-monospace,monospace" font-size="14" fill="#35694b">DOCUMENTED / NO OPEN DISPUTE</text>
            </svg>
            <div class="legend"><span><i class="dot" style="background:#b34628"></i>Open dispute</span><span><i class="dot" style="background:#efb545"></i>Scope continuity</span><span><i class="dot" style="background:#35694b"></i>Documented</span></div>
          </article>
          <article class="panel dark">
            <div class="panel-head"><div><h3>What changed</h3><p style="color:rgba(251,245,235,.65)">Same-link claim history</p></div></div>
            <ul class="activity">
              <li><i></i><div><b>Countertop protection added</b><span>Mitigation photo set linked · 18 min ago</span></div></li>
              <li><i></i><div><b>Carrier estimate v2 compared</b><span>Six line-level differences remain · 2 hr ago</span></div></li>
              <li><i></i><div><b>Homeowner update approved</b><span>Plain-language edition published · yesterday</span></div></li>
              <li><i></i><div><b>Flooring source note revised</b><span>Estimator accepted reviewer comment · Jul 24</span></div></li>
            </ul>
          </article>
        </div>
      </section>

      <section class="view" id="scope">
        <div class="eyebrow">Estimate comparison / six open items</div><h1>The difference is a set of decisions.</h1><p class="lede">Every delta carries the source estimate, a professional explanation, and the evidence needed for review.</p>
        <div class="toolbar"><div class="filters"><button class="chip active" data-scope-filter="All">All items</button><button class="chip" data-scope-filter="Disputed">Disputed</button><button class="chip" data-scope-filter="Missing">Missing</button></div><button class="btn" data-action="export-csv">Export comparison</button></div>
        <div class="table-wrap"><table><thead><tr><th>Room / scope item</th><th>Professional note</th><th>Contractor</th><th>Carrier</th><th>Difference</th><th>Status</th><th>Evidence</th></tr></thead><tbody id="scope-body"></tbody></table></div>
      </section>

      <section class="view" id="evidence">
        <div class="eyebrow">Evidence index / 27 sources</div><h1>Keep the proof attached to the point.</h1><p class="lede">The prototype groups evidence by decision instead of asking reviewers to search a photo folder. Local file selection is counted but never uploaded.</p>
        <div class="dropzone"><h3>Add local demo evidence</h3><p>Select files to demonstrate intake. This static prototype does not transmit or retain them.</p><input id="local-files" type="file" multiple accept="image/*,.pdf,.csv"><p id="local-file-summary" aria-live="polite">No local files selected.</p></div>
        <div class="evidence-grid">
          <article class="evidence-card wide"><span class="type">Estimate / version 03</span><h3>Contractor repair estimate</h3><p>Source for quantities, trades, and room-level scope. Six items are mapped to the carrier comparison.</p><footer>48 pages · parsed Jul 26 · reviewer approved</footer></article>
          <article class="evidence-card"><span class="type">Carrier / version 02</span><h3>Carrier estimate</h3><p>Baseline for the current line-level comparison.</p><footer>31 pages · received Jul 25</footer></article>
          <article class="evidence-card"><span class="type">Photos / 14 files</span><h3>Mitigation set</h3><p>Room, cabinet, flooring, and appliance-access evidence.</p><footer>Captured Jul 9–11</footer></article>
          <article class="evidence-card"><span class="type">Material / 2 files</span><h3>Flooring match research</h3><p>Supplier correspondence and product availability note.</p><footer>Linked to Great room flooring</footer></article>
          <article class="evidence-card"><span class="type">Correspondence / 5</span><h3>Carrier responses</h3><p>Decision history and outstanding questions.</p><footer>Latest response Jul 25</footer></article>
        </div>
      </section>

      <section class="view" id="supplement">
        <div class="hero-row"><div><div class="eyebrow">Draft packet / professional review required</div><h1>One packet. Three reading levels.</h1><p class="lede">A source-linked supplement narrative for professional review, plus a plain-language homeowner edition and an internal work queue.</p></div><div class="actions"><button class="btn" data-action="print">Print preview</button><button class="btn primary" data-action="generate">Refresh draft</button></div></div>
        <div class="packet">
          <article class="document">
            <div class="doc-head"><span>CLAIM LS-2407 · DRAFT · NOT SUBMITTED</span><h2>Scope difference brief</h2><p>Cedar Ridge water loss · prepared from contractor estimate v3 and carrier estimate v2</p></div>
            <div class="doc-section"><div class="eyebrow">Executive summary</div><h3>$10,510 remains under review across six items.</h3><p>The largest difference concerns continuous engineered flooring and required access/protection work. Each item below retains its source values and supporting evidence references.</p></div>
            <div class="doc-section"><div class="eyebrow">01 / Continuous flooring</div><h3>$3,680 difference · 7 evidence records</h3><p>The contractor scope treats the kitchen and great room as a continuous installation. The carrier estimate includes a smaller affected area. Professional review is required to confirm scope and material availability.</p></div>
            <div class="doc-section"><div class="eyebrow">02 / Cabinet access</div><h3>$2,480 difference · 4 evidence records</h3><p>Detach and reset is associated with access to the affected wall assembly. Photos and mitigation notes are indexed to this line.</p></div>
            <div class="doc-section"><div class="eyebrow">Open request</div><h3>Review the six mapped line items and record a decision.</h3><p>This artifact explains the submitted professional scope; it does not determine coverage, pricing accuracy, or entitlement.</p></div>
          </article>
          <aside class="packet-aside">
            <div class="check"><b>✓ Source values preserved</b><span>No amount is inferred by this prototype.</span></div>
            <div class="check"><b>✓ 27 evidence links indexed</b><span>Six disputed items have supporting context.</span></div>
            <div class="check"><b>△ Professional approval pending</b><span>Estimator must approve before external use.</span></div>
            <div class="check"><b>△ Production controls absent</b><span>Do not upload real claim data to this demo.</span></div>
            <button class="btn rust" data-action="approve">Mark demo draft reviewed</button>
          </aside>
        </div>
      </section>
    </main>
  </div>
  <div class="toast" role="status" aria-live="polite"></div>
  <script>
    const scopeItems = ${JSON.stringify(scopeItems)};
    const state = { view: localStorage.getItem('lossscope:view') || 'overview', filter: 'All', reviewed: localStorage.getItem('lossscope:reviewed') === 'true' };
    const money = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
    const toast = document.querySelector('.toast');
    function notify(message){ toast.textContent=message; toast.classList.add('show'); window.clearTimeout(window.__toastTimer); window.__toastTimer=window.setTimeout(()=>toast.classList.remove('show'),2600); }
    function showView(id){
      if(!document.getElementById(id)) id='overview';
      state.view=id; localStorage.setItem('lossscope:view',id);
      document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===id));
      document.querySelectorAll('[data-view-target]').forEach(b=>b.classList.toggle('active',b.dataset.viewTarget===id && b.closest('.nav')));
      history.replaceState(null,'',location.pathname+location.search);
      window.scrollTo(0,0);
    }
    function renderScope(room){
      const rows=scopeItems.filter(item=>(state.filter==='All'||item.status===state.filter)&&(!room||item.room===room));
      document.getElementById('scope-body').innerHTML=rows.map(item=>'<tr><td><b>'+item.room+'</b><br>'+item.item+'</td><td>'+item.note+'</td><td class="money">'+money.format(item.contractor)+'</td><td class="money">'+money.format(item.carrier)+'</td><td class="money"><b>'+money.format(item.delta)+'</b></td><td><span class="status '+item.status.toLowerCase()+'">'+item.status+'</span></td><td><button class="evidence-count" data-evidence-item="'+item.item+'">'+item.evidence+' records</button></td></tr>').join('') || '<tr><td colspan="7">No items match this view.</td></tr>';
    }
    document.querySelectorAll('[data-view-target]').forEach(button=>button.addEventListener('click',()=>showView(button.dataset.viewTarget)));
    document.querySelectorAll('[data-scope-filter]').forEach(button=>button.addEventListener('click',()=>{state.filter=button.dataset.scopeFilter;document.querySelectorAll('[data-scope-filter]').forEach(b=>b.classList.toggle('active',b===button));renderScope();}));
    document.querySelectorAll('.room').forEach(room=>room.addEventListener('click',()=>{state.filter='All';showView('scope');renderScope(room.dataset.room);notify('Filtered to '+room.dataset.room+'.');}));
    document.getElementById('scope-body').addEventListener('click',event=>{const button=event.target.closest('[data-evidence-item]');if(button){showView('evidence');notify('Opened evidence index for '+button.dataset.evidenceItem+'.');}});
    document.getElementById('local-files').addEventListener('change',event=>{const count=event.target.files.length;document.getElementById('local-file-summary').textContent=count?count+' local file'+(count===1?'':'s')+' selected. Nothing was uploaded.':'No local files selected.';document.getElementById('evidence-nav-count').textContent='('+(27+count)+')';});
    document.addEventListener('click',async event=>{
      const action=event.target.closest('[data-action]')?.dataset.action;if(!action)return;
      if(action==='share'){try{await navigator.clipboard.writeText(location.href);notify('Demo link copied.');}catch{notify('Copy unavailable; use the browser address bar.');}}
      if(action==='export-csv'){const rows=['Room,Item,Contractor,Carrier,Difference,Status',...scopeItems.map(i=>[i.room,i.item,i.contractor,i.carrier,i.delta,i.status].map(v=>'"'+String(v).replaceAll('"','""')+'"').join(','))];const blob=new Blob([rows.join('\\n')],{type:'text/csv'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='lossscope-demo-comparison.csv';a.click();URL.revokeObjectURL(a.href);notify('Demo comparison exported.');}
      if(action==='generate')notify('Draft refreshed from the six current demo differences.');
      if(action==='approve'){state.reviewed=true;localStorage.setItem('lossscope:reviewed','true');event.target.textContent='Demo draft reviewed ✓';notify('Local demo review state saved in this browser.');}
      if(action==='print')window.print();
    });
    renderScope();
    showView(state.view);
    if(state.reviewed){const approve=document.querySelector('[data-action="approve"]');if(approve)approve.textContent='Demo draft reviewed ✓';}
  </script>
</body>
</html>`
}

function controlRoadmapHtml() {
  const controls = [
    { id:'GV.RR-02', fn:'Govern', title:'Cybersecurity roles and responsibilities', priority:'High', owner:'Leadership', status:'Planned', evidence:'Policy draft' },
    { id:'ID.AM-01', fn:'Identify', title:'Hardware inventory maintained', priority:'High', owner:'IT', status:'In progress', evidence:'RMM export' },
    { id:'ID.RA-01', fn:'Identify', title:'Vulnerabilities identified and recorded', priority:'High', owner:'MSP', status:'In progress', evidence:'Scan report' },
    { id:'PR.AA-01', fn:'Protect', title:'Identity and credential management', priority:'Critical', owner:'IT', status:'Gap', evidence:'MFA export' },
    { id:'PR.DS-01', fn:'Protect', title:'Data-at-rest protection', priority:'Medium', owner:'IT', status:'Planned', evidence:'Encryption report' },
    { id:'PR.AT-01', fn:'Protect', title:'Security awareness program', priority:'Medium', owner:'HR', status:'Implemented', evidence:'Training roster' },
    { id:'DE.CM-01', fn:'Detect', title:'Networks and services monitored', priority:'Critical', owner:'MSP', status:'Gap', evidence:'Coverage map' },
    { id:'DE.AE-02', fn:'Detect', title:'Adverse events analyzed', priority:'High', owner:'MSP', status:'Planned', evidence:'Alert workflow' },
    { id:'RS.MA-01', fn:'Respond', title:'Incident response plan executed with third parties', priority:'High', owner:'Leadership', status:'Gap', evidence:'IR plan' },
    { id:'RS.CO-02', fn:'Respond', title:'Internal and external incident reporting', priority:'Medium', owner:'Legal', status:'Planned', evidence:'Contact tree' },
    { id:'RC.RP-01', fn:'Recover', title:'Recovery plan executed', priority:'Critical', owner:'IT', status:'In progress', evidence:'Restore test' },
    { id:'RC.CO-03', fn:'Recover', title:'Recovery communications verified', priority:'Medium', owner:'Leadership', status:'Implemented', evidence:'Call sheet' },
  ]
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="icon" href="data:,">
  <meta name="robots" content="noindex,nofollow">
  <meta name="description" content="ControlRoadmap interactive MSP cybersecurity remediation report prototype.">
  <title>ControlRoadmap — Client cybersecurity remediation</title>
  <style>
    :root{
      --navy:#17313b;--deep:#0b2028;--paper:#edf1ef;--panel:#f8faf9;--cyan:#238d98;
      --lime:#b9d85e;--amber:#d9a33a;--coral:#d86552;--ink:#18323b;--muted:#5e7278;
      --line:rgba(24,50,59,.16);--focus:#0874b9;--display:"Avenir Next","Segoe UI",system-ui,sans-serif;
      --body:"Avenir Next","Segoe UI",system-ui,sans-serif;
    }
    ${sharedReset}
    body{min-height:100vh;color:var(--ink);font-family:var(--body);background:var(--paper)}
    .prototype{padding:7px 18px;background:var(--lime);color:var(--deep);font:800 10px var(--body);text-align:center;letter-spacing:.1em;text-transform:uppercase}
    .topbar{height:68px;background:var(--deep);color:var(--paper);display:flex;align-items:center;justify-content:space-between;padding:0 26px;position:sticky;top:0;z-index:30}
    .wordmark{font:800 18px var(--display);letter-spacing:-.025em;text-decoration:none;display:flex;align-items:center;gap:11px}.mark{width:29px;height:29px;border:2px solid var(--cyan);border-radius:50%;position:relative}.mark:before{content:"";position:absolute;width:11px;height:2px;background:var(--lime);left:13px;top:13px;transform:rotate(-38deg);transform-origin:left}.mark:after{content:"";position:absolute;width:5px;height:5px;background:var(--cyan);border-radius:50%;left:11px;top:11px}
    .top-actions{display:flex;align-items:center;gap:10px}.top-actions span{font-size:11px;color:rgba(237,244,243,.66)}
    .btn{min-height:42px;border:1px solid currentColor;background:transparent;padding:9px 13px;font-weight:750;color:inherit;transition:background-color .16s ease,color .16s ease,transform .08s ease}.btn.primary{background:var(--lime);border-color:var(--lime);color:var(--deep)}.btn.cyan{background:var(--cyan);border-color:var(--cyan);color:#fff}.btn:hover{background:rgba(255,255,255,.09)}.btn.primary:hover{background:#cae878}.btn.cyan:hover{background:#187984}.btn:active{transform:translateY(1px)}
    .app{display:grid;grid-template-columns:244px minmax(0,1fr);min-height:calc(100vh - 96px)}
    aside{background:var(--navy);color:var(--paper);padding:26px 18px;position:sticky;top:68px;height:calc(100vh - 68px);overflow:auto}
    .client-label{font:800 10px ui-monospace,"SF Mono",monospace;letter-spacing:.12em;color:#67c6cf;text-transform:uppercase}.client-name{font:800 21px/1.15 var(--display);letter-spacing:-.02em;margin:10px 0}.client-meta{font-size:12px;color:rgba(237,244,243,.67)}
    .nav{display:grid;gap:5px;margin-top:30px}.nav button{min-height:44px;border:1px solid transparent;background:transparent;color:rgba(237,244,243,.68);padding:11px 12px;text-align:left;font-weight:750;transition:background-color .16s ease,color .16s ease}.nav button:hover{background:rgba(255,255,255,.06);color:#fff}.nav button.active{background:rgba(35,141,152,.18);border-color:rgba(103,198,207,.22);color:#fff}
    .scope-note{margin-top:34px;padding:14px;border:1px solid rgba(237,244,243,.16);font-size:11px;color:rgba(237,244,243,.6)}
    main{min-width:0;padding:34px clamp(20px,4vw,50px) 68px}.view{display:none}.view.active{display:block}
    .eyebrow{font:800 10px ui-monospace,"SF Mono",monospace;letter-spacing:.12em;color:#167782;text-transform:uppercase}
    h1,h2,h3{line-height:1.08;letter-spacing:-.03em}h1{font:850 50px/1.06 var(--display);max-width:820px;margin:11px 0 15px}h2{font:800 38px/1.08 var(--display);margin:0}h3{font:800 19px/1.2 var(--display);margin:0 0 10px}.lede{max-width:780px;font-size:17px;line-height:1.55;color:var(--muted);margin:0 0 26px}
    .hero-row{display:flex;justify-content:space-between;align-items:end;gap:22px;margin-bottom:28px}.hero-row .actions{display:flex;gap:9px;flex-wrap:wrap}
    .scoreband{display:grid;grid-template-columns:1.2fr repeat(3,1fr);background:var(--panel);border:1px solid var(--line)}
    .score{padding:18px 20px;border-right:1px solid var(--line)}.score:last-child{border:0}.score b{font:800 30px/1 var(--display);letter-spacing:-.03em;display:block}.score span{display:block;margin-top:7px;font-size:10px;color:var(--muted);letter-spacing:.08em;text-transform:uppercase}.score.overall{background:var(--deep);color:var(--paper)}.score.overall span{color:rgba(237,244,243,.66)}
    .functions{display:grid;grid-template-columns:repeat(6,1fr);gap:0;margin:18px 0 20px;border:1px solid var(--line);background:var(--panel)}.function{border-right:1px solid var(--line);padding:13px;min-width:0}.function:last-child{border-right:0}.function .code{font:800 10px ui-monospace,"SF Mono",monospace;color:var(--muted)}.function b{font:800 14px var(--display);display:block;margin:9px 0 14px;overflow-wrap:anywhere}.meter{height:5px;background:rgba(14,35,48,.11)}.meter i{display:block;height:100%;background:var(--cyan)}.function span{font:700 11px var(--display);display:block;margin-top:7px}
    .dashboard-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(300px,.85fr);gap:20px}.panel{border:1px solid var(--line);background:rgba(247,250,248,.82);padding:23px;min-width:0}.panel.dark{background:var(--navy);color:var(--paper)}.panel-head{display:flex;justify-content:space-between;align-items:start;gap:18px;margin-bottom:18px}.panel-head p{font-size:12px;color:var(--muted);margin:4px 0 0}
    .road{position:relative;padding:14px 0 4px}.road:before{content:"";position:absolute;left:11px;top:20px;bottom:15px;width:2px;background:linear-gradient(var(--cyan),var(--lime))}
    .milestone{position:relative;padding:0 0 23px 44px}.milestone:before{content:"";position:absolute;left:5px;top:3px;width:14px;height:14px;border:2px solid var(--navy);background:var(--panel);transform:rotate(45deg)}.milestone.now:before{background:var(--lime)}.milestone b{font:800 13px var(--display)}.milestone p{font-size:12px;color:var(--muted);margin:5px 0}
    .risks{list-style:none;padding:0;margin:0}.risks li{display:grid;grid-template-columns:auto 1fr auto;gap:13px;align-items:start;padding:15px 0;border-bottom:1px solid rgba(237,244,243,.13)}.risks li:last-child{border:0}.severity{width:9px;height:9px;margin-top:6px}.risks b{display:block;font-size:13px}.risks span{font-size:11px;color:rgba(237,244,243,.58)}.risk-score{font:800 13px var(--display);color:var(--lime)}
    .toolbar{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin:24px 0 13px}.filters{display:flex;gap:7px;flex-wrap:wrap}.chip{min-height:40px;border:1px solid var(--line);background:var(--panel);padding:8px 11px;font-size:11px;font-weight:750;transition:background-color .16s ease,border-color .16s ease}.chip:hover{border-color:rgba(24,50,59,.4)}.chip.active{background:var(--navy);border-color:var(--navy);color:#fff}
    .table-wrap{overflow:auto;border:1px solid var(--line);background:rgba(247,250,248,.84)}table{width:100%;border-collapse:collapse;min-width:870px}th,td{text-align:left;padding:14px;border-bottom:1px solid var(--line);font-size:12px}th{font:800 10px var(--display);letter-spacing:.09em;color:var(--muted);text-transform:uppercase}.control-id{font:800 11px var(--display);color:#157a84}.status{display:inline-block;padding:4px 7px;font:800 9px var(--display);text-transform:uppercase}.status.gap{background:rgba(232,114,92,.18);color:#9c2f1e}.status.in-progress{background:rgba(239,184,74,.2);color:#74500c}.status.planned{background:rgba(56,185,196,.15);color:#0b6971}.status.implemented{background:rgba(92,150,93,.16);color:#285e35}.priority{font:800 10px var(--display)}.priority.critical{color:#a33220}.control-action{border:0;background:transparent;color:#0a7480;font-weight:800;text-decoration:underline}
    .quarter-tabs{display:flex;gap:7px;margin:25px 0}.quarter-tabs button{min-height:40px;border:1px solid var(--line);background:var(--panel);padding:9px 14px;font:800 11px var(--display)}.quarter-tabs button.active{background:var(--cyan);border-color:var(--cyan);color:#fff}
    .roadmap-board{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.lane{border-top:1px solid var(--cyan);background:var(--panel);padding:22px;border-inline:1px solid var(--line);border-bottom:1px solid var(--line)}.lane:nth-child(2){border-top-color:var(--lime)}.lane:nth-child(3){border-top-color:var(--amber)}.lane .when{font:800 10px ui-monospace,"SF Mono",monospace;color:var(--muted);letter-spacing:.1em}.task{display:grid;grid-template-columns:auto 1fr;gap:10px;padding:14px 0;border-bottom:1px solid var(--line)}.task:last-child{border:0}.task input{width:18px;height:18px;margin-top:2px;accent-color:var(--cyan)}.task b{font-size:13px;display:block}.task span{font-size:11px;color:var(--muted)}
    .brief-layout{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:20px}.brief{background:#fff;border:1px solid var(--line);padding:clamp(25px,5vw,52px)}.brief-head{padding-bottom:22px;border-bottom:1px solid var(--navy)}.brief-head .brandline{font:800 10px ui-monospace,"SF Mono",monospace;letter-spacing:.1em}.brief-head h2{margin:10px 0}.brief-section{padding:22px 0;border-bottom:1px solid var(--line)}.brief-section:last-child{border:0}.brief-section p{color:var(--muted)}.brief-score{display:grid;grid-template-columns:120px 1fr;gap:25px;align-items:center}.dial{width:112px;height:112px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(var(--cyan) 0 58%,rgba(14,35,48,.1) 58%)}.dial:before{content:"58";width:82px;height:82px;border-radius:50%;background:#fff;display:grid;place-items:center;font:800 30px var(--display)}
    .brief-aside{display:grid;gap:12px;align-content:start}.note{padding:15px;border:1px solid var(--line);background:rgba(247,250,248,.82)}.note b{display:block;font:800 12px var(--display)}.note span{font-size:11px;color:var(--muted)}
    .toast{position:fixed;right:22px;bottom:22px;background:var(--deep);color:var(--paper);padding:15px 18px;max-width:360px;z-index:50;opacity:0;transform:translateY(100px);transition:.25s}.toast.show{opacity:1;transform:none}
    @media(max-width:1060px){.functions{grid-template-columns:repeat(3,1fr)}.function:nth-child(3){border-right:0}.function:nth-child(-n+3){border-bottom:1px solid var(--line)}.dashboard-grid,.brief-layout{grid-template-columns:1fr}.roadmap-board{grid-template-columns:1fr}.app{grid-template-columns:1fr}aside{position:static;height:auto}.nav{display:flex;overflow:auto}.nav button{white-space:nowrap}.scope-note{display:none}}
    @media(max-width:700px){.topbar{height:62px;padding:0 14px}.top-actions span,.top-actions .btn:first-of-type{display:none}.top-actions .btn{min-height:40px;padding-inline:11px}main{padding:28px 14px 56px}.hero-row{display:block}.hero-row .actions{margin-top:18px}.hero-row .actions .btn{flex:1}.scoreband{grid-template-columns:1fr 1fr}.score:nth-child(2){border-right:0}.score:nth-child(-n+2){border-bottom:1px solid var(--line)}.score b{font-size:23px}.functions{grid-template-columns:1fr 1fr}.function:nth-child(2n){border-right:0}.function:nth-child(3){border-right:1px solid var(--line)}.function:nth-child(-n+4){border-bottom:1px solid var(--line)}.brief-score{grid-template-columns:1fr}.app aside{padding:18px 12px}h1{font-size:36px}h2{font-size:30px}.lede{font-size:16px}.prototype{font-size:9px}}
    @media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
    @media print{.prototype,.topbar,aside,.hero-row .actions,.brief-aside,.toast{display:none!important}.app{display:block}main{padding:0}.view{display:none!important}#brief{display:block!important}.brief{border:0}}
  </style>
</head>
<body>
  <div class="prototype">Interactive prototype · fictional client data · NIST-aligned, not a certification</div>
  <header class="topbar"><a class="wordmark" href="#dashboard"><span class="mark"></span>ControlRoadmap</a><div class="top-actions"><span>Northstar Fabrication · Q3 review</span><button class="btn" data-action="copy">Copy demo link</button><button class="btn primary" data-view-target="brief">Client brief</button></div></header>
  <div class="app">
    <aside>
      <div class="client-label">Managed client</div><div class="client-name">Northstar<br>Fabrication</div><div class="client-meta">82 employees · 3 sites<br>Review owner: Apex MSP</div>
      <nav class="nav" aria-label="Cybersecurity workspace"><button class="active" data-view-target="dashboard">Dashboard</button><button data-view-target="controls">Controls <span>(12)</span></button><button data-view-target="roadmap">90-day roadmap</button><button data-view-target="brief">Client brief</button></nav>
      <div class="scope-note"><b>Product boundary</b><br>This prototype organizes assessment evidence and remediation decisions. It does not certify compliance or independently verify a security control.</div>
    </aside>
    <main>
      <section class="view active" id="dashboard">
        <div class="hero-row"><div><div class="eyebrow">Quarterly risk review / demo profile</div><h1>Turn assessment findings into approved work.</h1><p class="lede">A white-label client artifact that connects current evidence, target outcomes, remediation ownership, and the next business decision.</p></div><div class="actions"><button class="btn" data-view-target="controls">Review controls</button><button class="btn primary" data-view-target="roadmap">Open roadmap</button></div></div>
        <div class="scoreband"><div class="score overall"><b>58 / 100</b><span>Current posture · directional</span></div><div class="score"><b>3</b><span>Critical gaps</span></div><div class="score"><b>7</b><span>Evidence records due</span></div><div class="score"><b>90 days</b><span>First remediation horizon</span></div></div>
        <div class="functions">
          <div class="function"><span class="code">GV</span><b>Govern</b><div class="meter"><i style="width:52%"></i></div><span>52</span></div>
          <div class="function"><span class="code">ID</span><b>Identify</b><div class="meter"><i style="width:64%"></i></div><span>64</span></div>
          <div class="function"><span class="code">PR</span><b>Protect</b><div class="meter"><i style="width:61%"></i></div><span>61</span></div>
          <div class="function"><span class="code">DE</span><b>Detect</b><div class="meter"><i style="width:43%"></i></div><span>43</span></div>
          <div class="function"><span class="code">RS</span><b>Respond</b><div class="meter"><i style="width:48%"></i></div><span>48</span></div>
          <div class="function"><span class="code">RC</span><b>Recover</b><div class="meter"><i style="width:69%"></i></div><span>69</span></div>
        </div>
        <div class="dashboard-grid">
          <article class="panel"><div class="panel-head"><div><h3>Decision roadmap</h3><p>The work sequence is shaped by business impact and dependencies.</p></div><span class="eyebrow">Current quarter</span></div><div class="road">
            <div class="milestone now"><b>NOW · Approve identity baseline</b><p>Require MFA for remaining privileged and remote-access accounts.</p></div>
            <div class="milestone"><b>DAY 30 · Close monitoring coverage</b><p>Document network/service coverage and assign alert ownership.</p></div>
            <div class="milestone"><b>DAY 60 · Exercise incident response</b><p>Run a tabletop with leadership, MSP, insurer, and legal contacts.</p></div>
            <div class="milestone"><b>DAY 90 · Verify recovery evidence</b><p>Record a restore test and publish the next current profile.</p></div>
          </div></article>
          <article class="panel dark"><div class="panel-head"><div><h3>Highest business risks</h3><p style="color:rgba(237,244,243,.58)">Evidence-backed hypotheses</p></div></div><ul class="risks">
            <li><i class="severity" style="background:#e8725c"></i><div><b>Privileged access incomplete</b><span>Two admin paths lack enforced MFA evidence.</span></div><strong class="risk-score">9.1</strong></li>
            <li><i class="severity" style="background:#e8725c"></i><div><b>Detection coverage unverified</b><span>Plant-floor service coverage has no current map.</span></div><strong class="risk-score">8.4</strong></li>
            <li><i class="severity" style="background:#efb84a"></i><div><b>Incident roles not exercised</b><span>Plan exists; third-party handoffs are untested.</span></div><strong class="risk-score">7.6</strong></li>
          </ul></article>
        </div>
      </section>

      <section class="view" id="controls">
        <div class="eyebrow">Current profile / 12 demonstration outcomes</div><h1>Every finding needs an owner and evidence.</h1><p class="lede">Filter the working profile, inspect the source record, and move a remediation item into the plan. NIST CSF outcomes are used as an organizing language—not as a compliance certificate.</p>
        <div class="toolbar"><div class="filters"><button class="chip active" data-control-filter="All">All</button><button class="chip" data-control-filter="Critical">Critical</button><button class="chip" data-control-filter="Gap">Gaps</button><button class="chip" data-control-filter="Implemented">Implemented</button></div><button class="btn" data-action="export">Export profile</button></div>
        <div class="table-wrap"><table><thead><tr><th>Outcome</th><th>Function</th><th>Current evidence</th><th>Owner</th><th>Priority</th><th>Status</th><th>Action</th></tr></thead><tbody id="control-body"></tbody></table></div>
      </section>

      <section class="view" id="roadmap">
        <div class="eyebrow">Remediation portfolio / 90-day decision horizon</div><h1>Make the next quarter fundable.</h1><p class="lede">A small set of sequenced outcomes gives the MSP a service plan and gives the client a decision record. Checkboxes persist locally in this browser.</p>
        <div class="quarter-tabs"><button class="active" data-quarter="Q3">Q3 · Active</button><button data-quarter="Q4">Q4 · Draft</button><button data-quarter="Later">Backlog</button></div>
        <div class="roadmap-board">
          <article class="lane"><div class="when">DAYS 0–30 / CONTAIN</div><h3>Identity and visibility</h3><label class="task"><input type="checkbox" data-task="mfa"><span><b>Complete privileged MFA</b><span>Owner: IT · evidence: identity export</span></span></label><label class="task"><input type="checkbox" data-task="coverage"><span><b>Map monitoring coverage</b><span>Owner: MSP · evidence: service map</span></span></label><label class="task"><input type="checkbox" data-task="inventory"><span><b>Reconcile asset inventory</b><span>Owner: IT · evidence: RMM export</span></span></label></article>
          <article class="lane"><div class="when">DAYS 31–60 / EXERCISE</div><h3>Response readiness</h3><label class="task"><input type="checkbox" data-task="tabletop"><span><b>Run incident tabletop</b><span>Owner: Leadership · dependency: contact tree</span></span></label><label class="task"><input type="checkbox" data-task="reporting"><span><b>Approve reporting path</b><span>Owner: Legal · evidence: notification matrix</span></span></label><label class="task"><input type="checkbox" data-task="training"><span><b>Close role-based training gaps</b><span>Owner: HR · evidence: roster</span></span></label></article>
          <article class="lane"><div class="when">DAYS 61–90 / VERIFY</div><h3>Recovery proof</h3><label class="task"><input type="checkbox" data-task="restore"><span><b>Witness restore test</b><span>Owner: IT · evidence: test record</span></span></label><label class="task"><input type="checkbox" data-task="brief"><span><b>Publish executive review</b><span>Owner: MSP · evidence: signed decision brief</span></span></label><label class="task"><input type="checkbox" data-task="profile"><span><b>Issue updated current profile</b><span>Owner: MSP · dependency: all evidence</span></span></label></article>
        </div>
      </section>

      <section class="view" id="brief">
        <div class="hero-row"><div><div class="eyebrow">Client edition / draft for review</div><h1>A security report the business can decide from.</h1><p class="lede">The brief separates observed evidence, risk interpretation, proposed work, and client decisions. Every conclusion remains under MSP review.</p></div><div class="actions"><button class="btn" data-action="print">Print brief</button><button class="btn primary" data-action="refresh">Refresh from roadmap</button></div></div>
        <div class="brief-layout">
          <article class="brief">
            <div class="brief-head"><div class="brandline">APEX MSP / NORTHSTAR FABRICATION / Q3 2026</div><h2>Cybersecurity decision brief</h2><p>Current-profile prototype organized with NIST CSF 2.0 outcomes.</p></div>
            <div class="brief-section brief-score"><div class="dial" aria-label="Directional posture score 58 out of 100"></div><div><div class="eyebrow">Directional posture</div><h3>Foundations exist; three control gaps need executive ownership.</h3><p>The score is a prototype prioritization aid, not a NIST score, audit opinion, or certification.</p></div></div>
            <div class="brief-section"><div class="eyebrow">Decision 01</div><h3>Approve privileged identity remediation.</h3><p>Authorize the MSP and internal IT owner to close the two unevidenced MFA paths within 30 days.</p></div>
            <div class="brief-section"><div class="eyebrow">Decision 02</div><h3>Fund monitoring coverage validation.</h3><p>Create and approve a service coverage map for plant-floor systems, with named alert-response ownership.</p></div>
            <div class="brief-section"><div class="eyebrow">Decision 03</div><h3>Schedule one cross-functional incident exercise.</h3><p>Test the handoff among leadership, IT, MSP, insurer, and legal contacts before an actual event.</p></div>
          </article>
          <aside class="brief-aside"><div class="note"><b>12 outcomes reviewed</b><span>Six CSF 2.0 Functions represented.</span></div><div class="note"><b>3 critical gaps</b><span>Each has an owner and next evidence record.</span></div><div class="note"><b><span id="task-complete">0</span> roadmap tasks complete</b><span>Stored only in this browser.</span></div><div class="note"><b>Professional review required</b><span>No certification or guarantee is implied.</span></div><button class="btn cyan" data-action="approve">Mark demo brief approved</button></aside>
        </div>
      </section>
    </main>
  </div>
  <div class="toast" role="status" aria-live="polite"></div>
  <script>
    const controls=${JSON.stringify(controls)};
    const state={view:localStorage.getItem('controlroadmap:view')||'dashboard',filter:'All',controlStatus:JSON.parse(localStorage.getItem('controlroadmap:controls')||'{}'),tasks:JSON.parse(localStorage.getItem('controlroadmap:tasks')||'{}'),approved:localStorage.getItem('controlroadmap:approved')==='true'};
    const toast=document.querySelector('.toast');
    function notify(message){toast.textContent=message;toast.classList.add('show');window.clearTimeout(window.__controlToast);window.__controlToast=setTimeout(()=>toast.classList.remove('show'),2600);}
    function showView(id){if(!document.getElementById(id))id='dashboard';state.view=id;localStorage.setItem('controlroadmap:view',id);document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===id));document.querySelectorAll('[data-view-target]').forEach(b=>b.classList.toggle('active',b.dataset.viewTarget===id&&b.closest('.nav')));history.replaceState(null,'',location.pathname+location.search);window.scrollTo(0,0);}
    function currentStatus(item){return state.controlStatus[item.id]||item.status;}
    function renderControls(){
      const rows=controls.filter(item=>state.filter==='All'||item.priority===state.filter||currentStatus(item)===state.filter);
      document.getElementById('control-body').innerHTML=rows.map(item=>{const status=currentStatus(item);return '<tr><td><span class="control-id">'+item.id+'</span><br><b>'+item.title+'</b></td><td>'+item.fn+'</td><td>'+item.evidence+'</td><td>'+item.owner+'</td><td><span class="priority '+item.priority.toLowerCase()+'">'+item.priority+'</span></td><td><span class="status '+status.toLowerCase().replaceAll(' ','-')+'">'+status+'</span></td><td><button class="control-action" data-control-id="'+item.id+'">'+(status==='Implemented'?'Reopen':'Advance')+'</button></td></tr>';}).join('')||'<tr><td colspan="7">No outcomes match this filter.</td></tr>';
    }
    function saveTasks(){localStorage.setItem('controlroadmap:tasks',JSON.stringify(state.tasks));const count=Object.values(state.tasks).filter(Boolean).length;document.getElementById('task-complete').textContent=count;}
    document.querySelectorAll('[data-view-target]').forEach(button=>button.addEventListener('click',()=>showView(button.dataset.viewTarget)));
    document.querySelectorAll('[data-control-filter]').forEach(button=>button.addEventListener('click',()=>{state.filter=button.dataset.controlFilter;document.querySelectorAll('[data-control-filter]').forEach(b=>b.classList.toggle('active',b===button));renderControls();}));
    document.getElementById('control-body').addEventListener('click',event=>{const button=event.target.closest('[data-control-id]');if(!button)return;const item=controls.find(c=>c.id===button.dataset.controlId);const status=currentStatus(item);state.controlStatus[item.id]=status==='Gap'?'Planned':status==='Planned'?'In progress':status==='In progress'?'Implemented':'Gap';localStorage.setItem('controlroadmap:controls',JSON.stringify(state.controlStatus));renderControls();notify(item.id+' moved to '+state.controlStatus[item.id]+'.');});
    document.querySelectorAll('[data-task]').forEach(box=>{box.checked=!!state.tasks[box.dataset.task];box.addEventListener('change',()=>{state.tasks[box.dataset.task]=box.checked;saveTasks();notify(box.checked?'Roadmap evidence marked complete.':'Roadmap task reopened.');});});
    document.querySelectorAll('[data-quarter]').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('[data-quarter]').forEach(b=>b.classList.toggle('active',b===button));notify(button.dataset.quarter+' roadmap selected. This prototype shows the same demo work queue.');}));
    document.addEventListener('click',async event=>{const action=event.target.closest('[data-action]')?.dataset.action;if(!action)return;
      if(action==='copy'){try{await navigator.clipboard.writeText(location.href);notify('Demo link copied.');}catch{notify('Copy unavailable; use the address bar.');}}
      if(action==='export'){const rows=['Outcome,Function,Title,Evidence,Owner,Priority,Status',...controls.map(i=>[i.id,i.fn,i.title,i.evidence,i.owner,i.priority,currentStatus(i)].map(v=>'"'+String(v).replaceAll('"','""')+'"').join(','))];const blob=new Blob([rows.join('\\n')],{type:'text/csv'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='controlroadmap-demo-profile.csv';a.click();URL.revokeObjectURL(a.href);notify('Demo current profile exported.');}
      if(action==='print')window.print();
      if(action==='refresh')notify('Client brief refreshed from local demo state.');
      if(action==='approve'){state.approved=true;localStorage.setItem('controlroadmap:approved','true');event.target.textContent='Demo brief approved ✓';notify('Local demo approval saved in this browser.');}
    });
    renderControls();saveTasks();showView(state.view);if(state.approved){const button=document.querySelector('[data-action="approve"]');if(button)button.textContent='Demo brief approved ✓';}
  </script>
</body>
</html>`
}

function productPlanHtml() {
  const sourceRows = sources.map((s) => `<tr><td>${s.id}</td><td><a href="${s.url}">${s.title}</a></td><td>${s.use}</td></tr>`).join('')
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Product plan for LossScope and ControlRoadmap vertical products.">
  <title>Two wedges, one artifact engine — Product plan</title>
  <style>
    :root{--plum:#4b234d;--ink:#231b24;--paper:#f3eee6;--acid:#d9e568;--rust:#b34628;--cyan:#168894;--muted:#70646f;--line:rgba(75,35,77,.18);--focus:#006fc9;--display:"Iowan Old Style","Palatino Linotype",Georgia,serif;--body:"Avenir Next","Segoe UI",system-ui,sans-serif}
    ${sharedReset}
    body{color:var(--ink);font-family:var(--body);line-height:1.62;background:radial-gradient(circle at 88% 3%,rgba(217,229,104,.25),transparent 30rem),linear-gradient(rgba(75,35,77,.035) 1px,transparent 1px),var(--paper);background-size:auto,100% 31px}
    .mast{background:var(--plum);color:var(--paper);padding:28px 24px 90px}.mast-inner{max-width:1180px;margin:auto}.top{display:flex;justify-content:space-between;gap:20px;font:800 11px ui-monospace,monospace;letter-spacing:.1em;text-transform:uppercase}.hero{padding-top:96px}.kicker{font:800 12px ui-monospace,monospace;color:var(--acid);letter-spacing:.12em}.hero h1{font:700 clamp(58px,10vw,124px)/.83 var(--display);letter-spacing:-.065em;max-width:980px;margin:24px 0 35px}.hero p{font-size:22px;max-width:760px;color:rgba(243,238,230,.77)}
    .layout{max-width:1440px;margin:auto;display:grid;grid-template-columns:220px minmax(0,1000px);gap:54px;padding:0 24px;justify-content:center}.toc{position:sticky;top:0;align-self:start;padding:54px 0;font-size:12px}.toc b{display:block;font:800 10px ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase;margin-bottom:13px}.toc a{display:block;text-decoration:none;color:var(--muted);padding:6px 0}.toc a:hover{color:var(--plum)}
    main{min-width:0;border-inline:1px solid var(--line);background:rgba(255,255,255,.33)}section{padding:76px clamp(24px,6vw,68px);border-bottom:1px solid var(--line);min-width:0}.label{font:800 10px ui-monospace,monospace;color:var(--plum);letter-spacing:.13em;text-transform:uppercase}h2,h3{font-family:var(--display);line-height:1.03;letter-spacing:-.04em}h2{font-size:clamp(39px,6vw,65px);margin:14px 0 28px}h3{font-size:26px;margin:34px 0 12px}p{max-width:75ch}.verdict{font:700 clamp(25px,4vw,42px)/1.2 var(--display);padding:30px;background:var(--acid);transform:rotate(-.5deg);margin:28px 0}
    .scoreboard{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid var(--line);margin-top:30px}.scoreboard div{padding:20px;border-right:1px solid var(--line)}.scoreboard div:last-child{border:0}.scoreboard b{display:block;font:800 32px ui-monospace,monospace;color:var(--plum)}.scoreboard span{font-size:11px;color:var(--muted)}
    .products{display:grid;grid-template-columns:1fr 1fr;gap:16px}.product{padding:26px;border:1px solid var(--line);background:rgba(255,255,255,.55)}.product.loss{border-top:6px solid var(--rust)}.product.control{border-top:6px solid var(--cyan)}.product .tag{font:800 10px ui-monospace,monospace;letter-spacing:.1em}.product h3{font-size:35px;margin-top:18px}.product a.cta{display:inline-block;margin-top:14px;padding:10px 13px;background:var(--ink);color:var(--paper);text-decoration:none;font-weight:800}
    .flow{display:grid;grid-template-columns:repeat(5,1fr);gap:0;margin:34px 0}.flow div{padding:18px 14px;border:1px solid var(--line);border-right:0;background:rgba(255,255,255,.55);font-size:12px}.flow div:last-child{border-right:1px solid var(--line)}.flow b{display:block;font:800 10px ui-monospace,monospace;color:var(--plum);margin-bottom:8px}.flow span{font-family:var(--display);font-size:18px}
    table{width:100%;border-collapse:collapse;table-layout:fixed;margin:20px 0;background:rgba(255,255,255,.42)}th,td{padding:13px;text-align:left;vertical-align:top;border:1px solid var(--line);overflow-wrap:anywhere}th{font:800 10px ui-monospace,monospace;color:var(--plum);letter-spacing:.08em;text-transform:uppercase}td{font-size:13px}code{font-family:ui-monospace,monospace;background:rgba(75,35,77,.08);padding:2px 5px}
    .split{display:grid;grid-template-columns:1fr 1fr;gap:18px}.panel{padding:24px;border:1px solid var(--line);background:rgba(255,255,255,.5)}.panel h3{margin-top:0}.assumption{display:inline-block;font:800 9px ui-monospace,monospace;letter-spacing:.08em;background:rgba(179,70,40,.14);color:#7e2c18;padding:4px 7px}.verified{background:rgba(22,136,148,.14);color:#0d6770}
    .roadmap{display:grid;grid-template-columns:repeat(3,1fr);border:1px solid var(--line)}.roadmap article{padding:24px;border-right:1px solid var(--line)}.roadmap article:last-child{border:0}.roadmap b{font:800 10px ui-monospace,monospace;color:var(--plum)}ul{padding-left:20px}.sources td:first-child{width:60px;font-family:ui-monospace,monospace}
    @media(max-width:1100px){.layout{grid-template-columns:minmax(0,1fr)}.toc{display:none}}@media(max-width:740px){.products,.split,.scoreboard,.roadmap{grid-template-columns:1fr}.scoreboard div,.roadmap article{border-right:0;border-bottom:1px solid var(--line)}.flow{grid-template-columns:1fr}.flow div{border-right:1px solid var(--line);border-bottom:0}.flow div:last-child{border-bottom:1px solid var(--line)}table{display:block;overflow:auto;table-layout:auto}.mast{padding-inline:18px}section{padding-inline:20px}}
  </style>
</head>
<body>
  <header class="mast"><div class="mast-inner"><div class="top"><span>HTML Docs / vertical product studio</span><span>Product plan · 2026-07-27</span></div><div class="hero"><div class="kicker">Two commercial wedges · one governed artifact engine</div><h1>From source chaos to a decision.</h1><p>LossScope and ControlRoadmap should launch as narrow professional workspaces with shared infrastructure—not as a generic AI document suite and not as replacements for estimating or GRC systems.</p></div></div></header>
  <div class="layout">
    <nav class="toc"><b>Contents</b><a href="#decision">Decision</a><a href="#products">Products</a><a href="#positioning">Positioning</a><a href="#experience">Experience</a><a href="#platform">Shared platform</a><a href="#requirements">Requirements</a><a href="#gtm">Go to market</a><a href="#roadmap">Roadmap</a><a href="#metrics">Metrics</a><a href="#risks">Risks</a><a href="#deployments">Deployments</a><a href="#sources">Sources</a></nav>
    <main>
      <section id="decision"><div class="label">01 / Bottom line</div><h2>Prove the review loop before automating the domain judgment.</h2><div class="verdict">Build the artifact layer that professionals can inspect, correct, approve, share, and update. Leave estimating accuracy, insurance representation, security certification, and autonomous remediation outside the MVP.</div><p>Both products have the same commercial mechanism: collect an existing professional source bundle, turn it into a client-readable decision artifact, capture external review, and keep one versioned link current. The vertical vocabulary and workflows differ; the underlying document, region, comment, source, version, and approval primitives do not.</p><div class="scoreboard"><div><b>2</b><span>vertical products</span></div><div><b>1</b><span>shared artifact core</span></div><div><b>90</b><span>days to paid-repeat decision</span></div><div><b>0</b><span>unverified outcome claims</span></div></div></section>
      <section id="products"><div class="label">02 / Product definitions</div><h2>Different jobs. Deliberately different shells.</h2><div class="products">
        <article class="product loss"><span class="tag">PRIORITY 01 · PROPERTY CLAIMS</span><h3>LossScope</h3><p><strong>For</strong> restoration contractors, public adjusters, roofers, and mitigation firms managing disputed scopes.</p><p><strong>Job:</strong> explain every estimate difference with evidence and get the next review decision without rebuilding the claim narrative.</p><p><strong>MVP artifact:</strong> scope comparison, room map, evidence index, supplement narrative, homeowner edition, and version history.</p><p><strong>Initial price hypothesis:</strong> $99 per claim or $599 per office/month.</p><a class="cta" href="lossscope/index.html">Open LossScope prototype →</a></article>
        <article class="product control"><span class="tag">PRIORITY 02 · MSP CYBERSECURITY</span><h3>ControlRoadmap</h3><p><strong>For</strong> MSPs, vCISOs, and security consultants delivering recurring assessments and remediation work.</p><p><strong>Job:</strong> turn technical findings into an approved, funded remediation roadmap that produces follow-on service.</p><p><strong>MVP artifact:</strong> current profile, evidence-backed findings, business risks, 90-day plan, executive decisions, and quarterly versions.</p><p><strong>Initial price hypothesis:</strong> $199–$999 per client report or MSP platform plan.</p><a class="cta" href="controlroadmap/index.html">Open ControlRoadmap prototype →</a></article>
      </div></section>
      <section id="positioning"><div class="label">03 / Positioning</div><h2>Own the client decision artifact.</h2>
        <table><thead><tr><th></th><th>LossScope</th><th>ControlRoadmap</th></tr></thead><tbody>
          <tr><td><strong>Market category</strong></td><td>Property-loss claim collaboration workspace</td><td>White-label cybersecurity remediation report</td></tr>
          <tr><td><strong>Status quo</strong></td><td>Estimating export + photo folder + email + PDF supplement</td><td>Assessment spreadsheet + PDF report + ticket queue + quarterly deck</td></tr>
          <tr><td><strong>Unique value</strong></td><td>Every disputed line retains its amount, professional note, source evidence, decision, and revision history.</td><td>Every finding becomes an owned, sequenced business decision with current evidence and a client-facing edition.</td></tr>
          <tr><td><strong>Do not claim</strong></td><td>Estimate correctness, coverage, entitlement, or representation</td><td>NIST certification, compliance, verified security, or guaranteed risk reduction</td></tr>
        </tbody></table>
        <h3>Positioning statements</h3><p><strong>LossScope:</strong> For restoration firms whose correct estimate is still difficult to understand, LossScope is a claim collaboration workspace that turns estimates, photos, and correspondence into one evidence-backed scope. Unlike sending another PDF, every difference remains connected to its source, reviewer, and current decision.</p><p><strong>ControlRoadmap:</strong> For MSPs whose assessment reports fail to create approved work, ControlRoadmap is a white-label remediation artifact that connects technical evidence to business risk, ownership, and a sequenced plan. Unlike a static PDF or ticket export, the client can decide from the same living report the MSP updates each quarter.</p>
      </section>
      <section id="experience"><div class="label">04 / Core experience</div><h2>One five-stage product loop.</h2><div class="flow"><div><b>01 / INGEST</b><span>Source bundle</span><br>Estimates or assessment exports, evidence, notes</div><div><b>02 / STRUCTURE</b><span>Agent draft</span><br>Domain schema, evidence map, unresolved questions</div><div><b>03 / APPROVE</b><span>Professional control</span><br>Accept, revise, reject, or mark uncertain</div><div><b>04 / SHARE</b><span>Client edition</span><br>Role-based artifact on one current link</div><div><b>05 / REPEAT</b><span>New decision</span><br>Carrier response or quarterly evidence updates</div></div>
        <div class="split"><article class="panel"><h3>LossScope happy path</h3><ol><li>Create claim and import two estimate versions.</li><li>Map line differences to rooms and evidence.</li><li>Estimator approves the scope narrative.</li><li>Publish reviewer and homeowner editions.</li><li>Record response and issue the next supplement version.</li></ol></article><article class="panel"><h3>ControlRoadmap happy path</h3><ol><li>Create client and import assessment/evidence.</li><li>Map current and target outcomes.</li><li>Consultant approves findings and priorities.</li><li>Publish executive decisions and the 90-day roadmap.</li><li>Update evidence and issue the next quarterly profile.</li></ol></article></div>
      </section>
      <section id="platform"><div class="label">05 / Shared platform</div><h2>Reuse HTML Docs where the products are actually the same.</h2>
        <table><thead><tr><th>Shared primitive</th><th>LossScope specialization</th><th>ControlRoadmap specialization</th></tr></thead><tbody>
          <tr><td>Workspace + document</td><td>Office → claim → edition</td><td>MSP → client → quarterly review</td></tr>
          <tr><td>Source records</td><td>Estimates, photos, carrier letters</td><td>Assessment exports, policies, tool evidence</td></tr>
          <tr><td>Regions + comments</td><td>Scope line, room, supplement section</td><td>Outcome, finding, risk, roadmap item</td></tr>
          <tr><td>Versions + approval</td><td>Professional draft → reviewer/homeowner edition</td><td>Consultant draft → technical/executive edition</td></tr>
          <tr><td>Agent operation</td><td>Compare estimate versions; propose evidence links</td><td>Map evidence to outcomes; propose prioritization</td></tr>
          <tr><td>Export</td><td>Claim comparison CSV and printable packet</td><td>Current-profile CSV and printable client brief</td></tr>
        </tbody></table>
        <h3>Proposed domain entities</h3><p><code>organizations</code>, <code>workspaces</code>, <code>source_records</code>, <code>source_fragments</code>, <code>artifact_editions</code>, <code>approvals</code>, <code>decisions</code>, and <code>audit_events</code> remain shared. LossScope adds <code>claims</code>, <code>estimate_versions</code>, <code>scope_items</code>, and <code>evidence_links</code>. ControlRoadmap adds <code>clients</code>, <code>assessments</code>, <code>control_outcomes</code>, <code>findings</code>, and <code>roadmap_items</code>.</p>
      </section>
      <section id="requirements"><div class="label">06 / MVP and production requirements</div><h2>The prototypes demonstrate interaction. Production starts at the trust boundary.</h2>
        <div class="split"><article class="panel"><span class="assumption verified">VERIFIED IN PROTOTYPE</span><h3>Experience slice</h3><ul><li>Domain-specific dashboard and navigation</li><li>Filterable structured records</li><li>Client-ready artifact edition</li><li>CSV and print export</li><li>Local interaction state</li><li>Explicit product boundaries</li></ul></article><article class="panel"><span class="assumption">REQUIRED BEFORE LIVE DATA</span><h3>Production slice</h3><ul><li>Authentication, tenant isolation, and RLS</li><li>Encrypted storage and signed source access</li><li>Role-specific editions and least privilege</li><li>Immutable source hashes and audit events</li><li>Retention, deletion, export, and incident policy</li><li>Professional approval gates on agent output</li></ul></article></div>
        <h3>Non-goals for v1</h3><ul><li>Replacing estimating, claims-management, RMM, PSA, vulnerability, or GRC systems.</li><li>Autonomously submitting a claim, changing a security control, or asserting professional conclusions.</li><li>General-purpose workflow builders, broad framework libraries, or enterprise procurement features before paid-repeat proof.</li></ul>
      </section>
      <section id="gtm"><div class="label">07 / Go to market</div><h2>Sell a concierge conversion, then charge for the repeat.</h2>
        <table><thead><tr><th>Stage</th><th>LossScope</th><th>ControlRoadmap</th></tr></thead><tbody>
          <tr><td>Lead magnet</td><td>Free carrier-vs-contractor comparison for one active supplement</td><td>Free client-ready roadmap from one completed assessment</td></tr>
          <tr><td>Design partner</td><td>10 firms; 24-hour concierge build; must forward to homeowner or reviewer</td><td>8 MSPs; one historical client report; must use in a client review</td></tr>
          <tr><td>First paid event</td><td>Second claim or supplement version</td><td>Second client or quarterly revision</td></tr>
          <tr><td>Primary channel</td><td>Restoration associations, estimator consultants, public-adjuster and roofing networks</td><td>MSP communities, vCISO networks, security consultants, vendor co-marketing</td></tr>
          <tr><td>Proof story</td><td>Decision time, reviewer interaction, and fewer repeated explanations</td><td>Approved remediation action, follow-on service, and quarterly reuse</td></tr>
        </tbody></table>
        <h3>Tier-1 launch gate</h3><p>Do not run broad paid acquisition at prototype launch. Treat both as founder-led design-partner programs until each has five real workflows, three completed external review loops, one paid repeat, and an approved trust posture. Only then create named case studies and scale content or partner distribution.</p>
      </section>
      <section id="roadmap"><div class="label">08 / 90-day roadmap</div><h2>Two products enter. Evidence chooses the company.</h2><div class="roadmap">
        <article><b>DAYS 1–30 / REAL MATERIAL</b><h3>Concierge proof</h3><ul><li>15 buyer interviews per wedge</li><li>Five redacted source bundles</li><li>Two schema revisions</li><li>One professional approval workflow each</li></ul></article>
        <article><b>DAYS 31–60 / LIVE REVIEW</b><h3>Behavior proof</h3><ul><li>Five completed artifacts per wedge</li><li>External reviewer interaction</li><li>Measure time and decision movement</li><li>Charge for the second workflow</li></ul></article>
        <article><b>DAYS 61–90 / COMMIT</b><h3>Product decision</h3><ul><li>Three repeat payments in one wedge</li><li>Stable shared/domain boundary</li><li>Security implementation plan</li><li>Kill, park, or fund each wedge</li></ul></article>
      </div></section>
      <section id="metrics"><div class="label">09 / Measurement</div><h2>Instrument the artifact behavior.</h2><table><thead><tr><th>Stage</th><th>Event</th><th>Decision gate</th></tr></thead><tbody>
        <tr><td>Intent</td><td><code>design_partner_requested</code></td><td>Qualified buyer with real source material</td></tr>
        <tr><td>Activation</td><td><code>source_bundle_received</code> → <code>draft_ready</code></td><td>Review-ready inside promised SLA</td></tr>
        <tr><td>Trust</td><td><code>professional_approved</code></td><td>Every external edition has a named approver</td></tr>
        <tr><td>Collaboration</td><td><code>external_reviewer_opened</code>, <code>decision_recorded</code></td><td>Artifact moves the real workflow</td></tr>
        <tr><td>Retention</td><td><code>second_workspace_paid</code></td><td>At least three of five completed pilots repeat</td></tr>
      </tbody></table><p>Primary product metric: <strong>paid artifacts that produce an external review decision.</strong> Supporting metrics: time to approved draft, external open rate, comment/decision rate, revision count, professional correction rate, and paid repeat by source type.</p></section>
      <section id="risks"><div class="label">10 / Risks and mitigations</div><h2>The danger is believing the document is the judgment.</h2><table><thead><tr><th>Risk</th><th>Why it matters</th><th>Mitigation</th></tr></thead><tbody>
        <tr><td>Source or model error</td><td>A polished artifact can make a weak assertion look authoritative.</td><td>Expose source values, uncertainty, proposed changes, and named approval state.</td></tr>
        <tr><td>Sensitive customer data</td><td>Claims and security evidence can reveal homes, systems, credentials, or vulnerabilities.</td><td>Do not accept live data before isolation, access, retention, encryption, and audit controls are verified.</td></tr>
        <tr><td>Workflow replacement anxiety</td><td>Buyers already rely on estimating, PSA, RMM, or GRC tools.</td><td>Position as the client-facing decision layer above the system of record; start with export/import.</td></tr>
        <tr><td>Services trap</td><td>Concierge conversion can hide an uneconomic product.</td><td>Track minutes per source, correction rate, template reuse, and gross margin from the first pilot.</td></tr>
        <tr><td>Framework or regulatory implication</td><td>Names and scores can be mistaken for certification or coverage decisions.</td><td>Use narrow language, preserve professional control, and place boundaries next to conclusions.</td></tr>
      </tbody></table></section>
      <section id="deployments"><div class="label">11 / Published prototypes</div><h2>Production endpoints</h2><div class="products"><article class="product loss"><span class="tag">LOSSSCOPE</span><h3>${lossUrl}</h3><p>Public interactive prototype with fictional claim data and no server-side intake.</p>${lossUrl.startsWith('http') ? `<a class="cta" href="${lossUrl}">Open production endpoint →</a>` : ''}</article><article class="product control"><span class="tag">CONTROLROADMAP</span><h3>${controlUrl}</h3><p>Public interactive prototype with fictional client data and no compliance assertion.</p>${controlUrl.startsWith('http') ? `<a class="cta" href="${controlUrl}">Open production endpoint →</a>` : ''}</article></div></section>
      <section id="sources"><div class="label">12 / Evidence</div><h2>Source manifest</h2><p>Source facts establish workflow and framework context. Product scores, prices, channel choices, and conversion targets are explicit hypotheses until customer behavior validates them.</p><table class="sources"><thead><tr><th>ID</th><th>Source</th><th>Used for</th></tr></thead><tbody>${sourceRows}</tbody></table></section>
    </main>
  </div>
</body>
</html>`
}

const vercelConfig = {
  cleanUrls: true,
  trailingSlash: false,
  headers: [
    {
      source: '/(.*)',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        { key: 'Content-Security-Policy', value: "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'" },
      ],
    },
  ],
}

const readme = `# LossScope + ControlRoadmap vertical pilots

This package contains:

- \`product-plan.html\` — the shared product, launch, architecture, trust, and measurement plan.
- \`lossscope/index.html\` — interactive property-loss claim workspace prototype.
- \`controlroadmap/index.html\` — interactive MSP cybersecurity remediation prototype.
- \`sources.json\` — authoritative source manifest.
- \`deployment.json\` — production Vercel endpoints after publication.

Both products are deliberately static prototypes with fictional data. Browser interactions persist in localStorage. Local file selection in LossScope is never transmitted. Neither prototype should receive real claim or security data.

Regenerate:

\`\`\`bash
node products/vertical-pilots-2026-07-27/generate.mjs
\`\`\`

After deployment, embed endpoint URLs in the product plan:

\`\`\`bash
LOSSSCOPE_URL=https://... CONTROLROADMAP_URL=https://... \\
  node products/vertical-pilots-2026-07-27/generate.mjs
\`\`\`
`

fs.writeFileSync(path.join(lossDir, 'index.html'), lossScopeHtml())
fs.writeFileSync(path.join(controlDir, 'index.html'), controlRoadmapHtml())
fs.writeFileSync(path.join(lossDir, 'vercel.json'), `${JSON.stringify(vercelConfig, null, 2)}\n`)
fs.writeFileSync(path.join(controlDir, 'vercel.json'), `${JSON.stringify(vercelConfig, null, 2)}\n`)
fs.writeFileSync(path.join(root, 'product-plan.html'), productPlanHtml())
fs.writeFileSync(path.join(root, 'sources.json'), `${JSON.stringify(sources, null, 2)}\n`)
fs.writeFileSync(path.join(root, 'README.md'), readme)

if (!fs.existsSync(deploymentPath)) {
  fs.writeFileSync(deploymentPath, `${JSON.stringify({ lossscope: null, controlroadmap: null }, null, 2)}\n`)
}

console.log(`Generated LossScope, ControlRoadmap, and product plan in ${root}`)

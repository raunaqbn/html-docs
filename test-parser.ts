import { parseHtml, reconstructHtml } from './lib/html-parser'

const html = `<!DOCTYPE html>
<html>
<head><title>Anthropic Voice AI Coding Interview</title></head>
<body>
<aside>
  <h2>Anthropic Voice AI</h2>
  <p>CODING INTERVIEW REFERENCE</p>
  <h3>Overview</h3>
  <ul>
    <li><a href="#exec">Executive Summary</a></li>
    <li><a href="#loop">The Interview Loop</a></li>
  </ul>
  <h3>Section A — Confirmed Anthropic Questions</h3>
  <ul>
    <li><a href="#a1">A1. The Canonical Six</a>
      <ul>
        <li><a href="#a11">A1.1 Web Crawler</a></li>
        <li><a href="#a12">A1.2 LRU + Persistence</a></li>
      </ul>
    </li>
  </ul>
</aside>
<main>
  <header>INTERVIEW COUNTDOWN</header>
  <h1>Coding Q1 with Michael Poutre</h1>
  <p>Thursday, May 21, 2026 · 12:00pm PT</p>
  <div>--</div><div>DAYS</div>
</main>
<article>
  <h1>Anthropic Voice AI Coding Interview</h1>
  <p>A comprehensive reference assembled from every publicly accessible Anthropic interview report — Glassdoor, Blind, 1point3acres, LeetCode Discuss, Reddit, Linkjob, IGotAnOffer, candidate Medium write-ups, Anthropic's own engineering blog, and adjacent voice-AI lab sources. <strong>Each question now includes a "pattern" concept block</strong> explaining the underlying idea, not just the final code.</p>
  <p><strong>Target role:</strong> Voice AI on-site, 1 coding round</p>
  <h2>Executive summary</h2>
  <p>Anthropic uses a <strong>small, well-known coding bank</strong> for live rounds (≈6 canonical questions) and a <strong>4-tier CodeSignal OA</strong> for asynchronous screens.</p>
</article>
</body>
</html>`

const result = parseHtml(html)
console.log("=== SHELL (first 2000 chars) ===")
console.log(result.shellHtml.slice(0, 2000))
console.log("\n=== REGIONS COUNT ===", Object.keys(result.regions).length)
console.log("\n=== SAMPLE REGIONS ===")
const keys = Object.keys(result.regions).slice(0, 8)
for (const k of keys) console.log(`  ${k}: ${JSON.stringify(result.regions[k]).slice(0, 80)}`)

// Test reconstruction
const reconstructed = reconstructHtml(result.shellHtml, result.regions)
console.log("\n=== ANY UNSUBSTITUTED PLACEHOLDERS? ===")
const remaining = reconstructed.match(/\{\{region-[a-f0-9]+\}\}/g)
if (remaining) {
  console.log("FOUND UNSUBSTITUTED:", remaining)
} else {
  console.log("All substituted correctly")
}

// SessionStart hook — publish a Session Canvas doc and bind it to this session.
// stdout JSON: systemMessage (shown to user) + additionalContext (given to Claude).

import { readFileSync } from "node:fs";
import path from "node:path";
import {
  API_BASE, SLOTS, api, ensureFleet, esc, git, loadFleet, loadState, nowTime,
  patchRegion, projectDir, readStdinJson, saveState, statusHtml, updateFleet,
} from "./canvas-lib.mjs";

function contextFor(state) {
  return [
    "## Session Canvas (live companion doc)",
    `A live html-doc mirrors this session at: ${state.url}`,
    `doc_id: ${state.docId} | token: ${state.token} | api: ${API_BASE}`,
    `region keys: ${JSON.stringify(state.regions)}`,
    "Hooks keep the status/plan/activity/diff regions fresh automatically.",
    "YOUR job (see .claude/skills/canvas/SKILL.md): when you produce a substantial",
    "deliverable (a plan, architecture sketch, findings, summary), also render it as",
    "compact HTML into the `stage` region — DRAW structure as diagrams (cv-flow /",
    "cv-fbox / cv-farrow helper classes) rather than describing it — and write a",
    "debrief into the `debrief` region when wrapping up. PATCH a region with:",
    `curl -sS -X PATCH '${API_BASE}/api/v1/docs/${state.docId}/regions/<region_key>' -H 'x-doc-token: ${state.token}' -H 'Content-Type: application/json' -d '{"content":"<compact html>"}'`,
    "Viewer comments on the doc arrive automatically between turns — address them when they do.",
  ].join("\n");
}

function output(state, note, fleetUrl) {
  const fleetLine = fleetUrl ? `\n◈ Mission control: ${fleetUrl}` : "";
  process.stdout.write(JSON.stringify({
    systemMessage: `◈ Session canvas live: ${state.url}${note ? ` (${note})` : ""}${fleetLine}`,
    hookSpecificOutput: {
      hookEventName: "SessionStart",
      additionalContext: contextFor(state),
    },
  }));
}

async function main() {
  if (process.env.CANVAS_DISABLED === "1") return;
  const input = readStdinJson();
  const sessionId = input.session_id;
  if (!sessionId) return;
  const dir = projectDir(input);

  // Resume/compact/clear re-fires SessionStart — reuse the existing canvas.
  const existing = loadState(dir, sessionId);
  if (existing?.docId) {
    output(existing, "resumed", loadFleet(dir)?.url);
    return;
  }

  const template = readFileSync(path.join(dir, ".claude", "canvas", "template.html"), "utf8");
  const repo = path.basename(dir);
  const branch = git(dir, "rev-parse --abbrev-ref HEAD") || "no-branch";
  const date = new Date().toISOString().slice(0, 10);
  const title = `${repo} · ${branch} · ${date}`;
  const html = template.replace("%%TITLE%%", esc(title));

  const created = await api(`/api/v1/docs?title=${encodeURIComponent(title)}`, {
    method: "POST",
    headers: { "Content-Type": "text/html" },
    body: html,
  });
  const docId = created.id;
  const token = created.token;
  let url = created.editUrl || `/d/${docId}?token=${token}`;
  if (url.startsWith("/")) url = `${API_BASE}${url}`;

  // Second pass: bake doc id + token into the composer script and re-PUT the
  // full doc (regions re-derive; no comments exist yet so nothing orphans).
  await api(`/api/v1/docs/${docId}`, {
    method: "PUT",
    token,
    headers: { "Content-Type": "text/html" },
    body: html.replace("%%DOC_ID%%", docId).replace("%%TOKEN%%", token),
  });

  // Region keys are random per import — discover them via sentinel strings.
  const doc = await api(`/api/v1/docs/${docId}`, { token });
  const regions = {};
  for (const slot of SLOTS) {
    const hit = (doc.regions || []).find((r) => r.content?.includes(`canvas-slot-${slot}`));
    if (hit) regions[slot] = hit.region_key;
  }

  const state = {
    docId, token, url, regions,
    sessionId,
    startedAt: new Date().toISOString(),
    seen: [],
    activity: [],
    lastPatch: {},
  };
  saveState(dir, sessionId, state);

  // Replace visible sentinels with clean empty states.
  await patchRegion(state, "status", statusHtml("working", "working", `${repo} · ${branch} · started ${nowTime()}`));
  await patchRegion(state, "plan", `<p class="cv-stage-empty">No plan yet.</p>`);
  await patchRegion(state, "activity", `<div class="cv-feed"><div><span class="t">${nowTime()}</span> session started</div></div>`);
  await patchRegion(state, "diff", `<p class="cv-diff">working tree clean</p>`);
  await patchRegion(state, "stage", `<p class="cv-stage-empty">The session will render its deliverable here.</p>`);
  await patchRegion(state, "chat", `<p class="cv-stage-empty">The conversation will appear here.</p>`);
  await patchRegion(state, "debrief", `<p class="cv-debrief-empty">Written when the session wraps up.</p>`);

  // Register this session on the Mission Control fleet board.
  let fleetUrl;
  try {
    const fleet = await ensureFleet(dir, path.join(dir, ".claude", "canvas"));
    fleetUrl = fleet?.url;
    await updateFleet(dir, sessionId, {
      title: `${repo} · ${branch}`,
      url: state.url,
      status: "working",
      step: "session started",
    });
  } catch {}

  output(state, undefined, fleetUrl);
}

main().catch(() => {});

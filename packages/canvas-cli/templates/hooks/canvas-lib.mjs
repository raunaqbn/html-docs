// Shared helpers for the Session Canvas hooks.
// Hooks must never disturb the session: every export swallows network errors
// and every fetch carries a hard timeout.

import { chmodSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";

export const API_BASE = process.env.CANVAS_API_BASE || "https://www.html-docs.com";
export const SLOTS = ["status", "plan", "activity", "diff", "stage", "chat", "debrief"];
export const AGENT_NAME = "Session Canvas";
const CHAT_CAP = 12;

export function projectDir(input) {
  return process.env.CLAUDE_PROJECT_DIR || input?.cwd || process.cwd();
}

export function readStdinJson() {
  try {
    const raw = readFileSync(0, "utf8");
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function stateDir(dir) {
  return path.join(dir, ".claude", "canvas", "state");
}

export function statePath(dir, sessionId) {
  return path.join(stateDir(dir), `${sessionId}.json`);
}

export function loadState(dir, sessionId) {
  try {
    return JSON.parse(readFileSync(statePath(dir, sessionId), "utf8"));
  } catch {
    return null;
  }
}

function writePrivateFile(file, contents) {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, contents, { mode: 0o600 });
  // mode only applies on creation. Tighten older installations on update too.
  chmodSync(file, 0o600);
}

export function saveState(dir, sessionId, state) {
  writePrivateFile(statePath(dir, sessionId), JSON.stringify(state, null, 2));
}

export async function api(pathname, { method = "GET", token, body, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h["x-doc-token"] = token;
  const res = await fetch(`${API_BASE}${pathname}`, {
    method,
    headers: h,
    body,
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`${method} ${pathname} -> ${res.status}`);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// Slots whose latest HTML is also mirrored to a local file so the desktop
// app (Mission Control) can render the same content without the cloud.
const MIRRORED_SLOTS = new Set(["stage", "debrief", "plan"]);

function mirrorSlotLocally(state, slot, html) {
  if (!MIRRORED_SLOTS.has(slot) || !state.sessionId) return;
  try {
    const dir = stateDir(process.env.CLAUDE_PROJECT_DIR || process.cwd());
    writePrivateFile(path.join(dir, `${state.sessionId}.${slot}.html`), html);
  } catch {
    // local mirror is best-effort; never disturb the session
  }
}

export async function patchRegion(state, slot, html) {
  mirrorSlotLocally(state, slot, html);
  const key = state.regions?.[slot];
  if (!key) return;
  await api(`/api/v1/docs/${state.docId}/regions/${key}`, {
    method: "PATCH",
    token: state.token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: html }),
  });
}

// Throttled patch: skips if the same slot was written < minMs ago. State is
// mutated (lastPatch) — caller is responsible for saving state afterwards.
export async function patchRegionThrottled(state, slot, html, minMs = 1500) {
  const now = Date.now();
  state.lastPatch = state.lastPatch || {};
  if (now - (state.lastPatch[slot] || 0) < minMs) return false;
  state.lastPatch[slot] = now;
  await patchRegion(state, slot, html);
  return true;
}

export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function nowTime() {
  return new Date().toTimeString().slice(0, 5);
}

// git on this machine needs DEVELOPER_DIR when Xcode license is unaccepted
export function git(dir, args) {
  try {
    return execSync(`git ${args}`, {
        cwd: dir,
        env: { ...process.env, DEVELOPER_DIR: "/Library/Developer/CommandLineTools" },
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 4000,
      })
      .toString()
      .trim();
  } catch {
    return "";
  }
}


export function statusHtml(stateLabel, cls, metaText) {
  return `<p class="cv-status"><span class="cv-pill ${cls}">${esc(stateLabel)}</span><span class="cv-meta">${esc(metaText)}</span></p>`;
}

// ---------- conversation mirror ----------

const WHO_LABEL = { you: "You (terminal)", viewer: "Viewer (canvas)", claude: "Claude" };

export function pushChat(state, who, text) {
  state.chat = state.chat || [];
  state.chat.push({ who, t: nowTime(), text: String(text).slice(0, 700) });
  if (state.chat.length > CHAT_CAP) state.chat = state.chat.slice(-CHAT_CAP);
}

export function chatHtml(state) {
  if (!state.chat?.length) return `<p class="cv-stage-empty">The conversation will appear here.</p>`;
  const rows = state.chat
    .map((m) => `<div class="msg ${m.who}"><span class="who">${esc(WHO_LABEL[m.who] || m.who)} · ${esc(m.t)}</span><div class="body">${esc(m.text)}</div></div>`)
    .join("");
  return `<div class="cv-chat">${rows}</div>`;
}

// ---------- local steering (desktop app → session, no cloud) ----------
// The desktop app appends NDJSON messages to
// .claude/canvas/steering/<sessionId>.jsonl; hooks consume unseen ones and
// ack by adding their ids to state.seen (ids carry a "local:" prefix so
// they can't collide with cloud comment ids). Append-only: hooks never
// rewrite the file, so there is no writer/reader race beyond a partial
// trailing line, which is skipped and picked up on the next read.

function steeringPath(dir, sessionId) {
  return path.join(dir, ".claude", "canvas", "steering", `${sessionId}.jsonl`);
}

export function fetchLocalSteering(dir, state) {
  let raw;
  try {
    raw = readFileSync(steeringPath(dir, state.sessionId), "utf8");
  } catch {
    return [];
  }
  const seen = new Set(state.seen || []);
  const out = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; } // partial trailing line
    if (msg?.id && msg?.text && !seen.has(msg.id)) out.push(msg);
  }
  return out;
}

// Marks local messages seen and mirrors them into the chat. Mutates state —
// caller saves state and patches the chat region. No cloud resolve needed.
export function consumeLocalSteering(state, msgs) {
  state.seen = [...(state.seen || []), ...msgs.map((m) => m.id)];
  for (const m of msgs) pushChat(state, "viewer", m.text);
  return msgs.map((m) => `- ${m.author || "Desktop app"}: ${m.text}`).join("\n");
}

// ---------- steering comments (shared by activity + stop hooks) ----------

function flatten(comments) {
  const out = [];
  for (const c of comments || []) {
    out.push(c);
    if (Array.isArray(c.replies)) out.push(...flatten(c.replies));
  }
  return out;
}

export async function fetchFreshComments(state) {
  const res = await api(`/api/v1/docs/${state.docId}/comments?resolved=false`, { token: state.token });
  const seen = new Set(state.seen || []);
  // Consume everything except our own acks/replies — humans have agent_name
  // null, and comments from *other* agents are legitimate steering too.
  return flatten(res.comments).filter((c) => c.agent_name !== AGENT_NAME && !seen.has(c.id));
}

export function describeComment(state, c) {
  const slot = Object.entries(state.regions || {}).find(([, k]) => k === c.region_key)?.[0];
  const where = slot ? ` on the ${slot} section` : c.region_key ? ` on region ${c.region_key}` : "";
  const anchor = c.selected_text ? ` (anchored to: "${c.selected_text}")` : "";
  return `- ${c.author_name || "Viewer"}${where}${anchor}: ${c.content}`;
}

// Marks fresh comments seen, resolves them as ack, and mirrors them into the
// chat. Mutates state — caller saves state and patches the chat region.
export async function consumeComments(state, fresh) {
  state.seen = [...(state.seen || []), ...fresh.map((c) => c.id)];
  for (const c of fresh) pushChat(state, "viewer", c.content);
  await Promise.allSettled(
    fresh.map((c) =>
      api(`/api/v1/docs/${state.docId}/comments/${c.id}/resolve`, {
        method: "POST",
        token: state.token,
        headers: { "Content-Type": "application/json", "x-agent-name": AGENT_NAME },
        body: JSON.stringify({ resolved: true }),
      })
    )
  );
  return fresh.map((c) => describeComment(state, c)).join("\n");
}

// ---------- Mission Control (fleet doc, shared across sessions) ----------

const FLEET_TTL_MS = 24 * 60 * 60 * 1000;

function fleetPath(dir) {
  return path.join(dir, ".claude", "canvas", "fleet.json");
}

export function loadFleet(dir) {
  try {
    return JSON.parse(readFileSync(fleetPath(dir), "utf8"));
  } catch {
    return null;
  }
}

// Creates the fleet doc on first use; returns fleet state or null on failure.
export async function ensureFleet(dir, templateDir) {
  const existing = loadFleet(dir);
  if (existing?.docId) return existing;

  const template = readFileSync(path.join(templateDir, "fleet-template.html"), "utf8");
  const repo = path.basename(dir);
  const title = `Mission Control · ${repo}`;
  const created = await api(`/api/v1/docs?title=${encodeURIComponent(title)}`, {
    method: "POST",
    headers: { "Content-Type": "text/html" },
    body: template.replace("%%TITLE%%", esc(title)),
  });
  let url = created.editUrl || `/d/${created.id}?token=${created.token}`;
  if (url.startsWith("/")) url = `${API_BASE}${url}`;

  const doc = await api(`/api/v1/docs/${created.id}`, { token: created.token });
  const grid = (doc.regions || []).find((r) => r.content?.includes("canvas-slot-fleetgrid"));
  if (!grid) return null;

  const fleet = { docId: created.id, token: created.token, url, gridRegion: grid.region_key, sessions: {} };
  writePrivateFile(fleetPath(dir), JSON.stringify(fleet, null, 2));
  return fleet;
}

function fleetGridHtml(fleet) {
  const entries = Object.entries(fleet.sessions || {})
    .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
  if (!entries.length) return `<p class="fl-empty">No sessions yet — start one in this repo.</p>`;
  const cards = entries.map(([sid, s]) => {
    const cls = s.status === "working" ? "working" : "idle";
    const when = new Date(s.updatedAt || Date.now()).toTimeString().slice(0, 5);
    return `<div class="fl-card">
<div class="fl-head"><span class="fl-dot ${cls}"></span><span class="fl-title">${esc(s.title || sid.slice(0, 8))}</span><span class="fl-pill ${cls}">${esc(s.status || "idle")}</span></div>
<div class="fl-step">${esc(s.step || "—")}</div>
<div class="fl-foot"><a href="${esc(s.url || "#")}">open canvas →</a><span class="fl-time">updated ${esc(when)}</span></div>
</div>`;
  }).join("");
  return `<div class="fleet-grid">${cards}</div>`;
}

// Merge a session's card into the fleet and re-render the grid region.
// Re-reads fleet.json at call time so concurrent sessions converge.
export async function updateFleet(dir, sessionId, patch) {
  const fleet = loadFleet(dir);
  if (!fleet?.docId) return;
  const now = Date.now();
  fleet.sessions = fleet.sessions || {};
  fleet.sessions[sessionId] = { ...(fleet.sessions[sessionId] || {}), ...patch, updatedAt: now };
  for (const [sid, s] of Object.entries(fleet.sessions)) {
    if (now - (s.updatedAt || 0) > FLEET_TTL_MS) delete fleet.sessions[sid];
  }
  writePrivateFile(fleetPath(dir), JSON.stringify(fleet, null, 2));
  await api(`/api/v1/docs/${fleet.docId}/regions/${fleet.gridRegion}`, {
    method: "PATCH",
    token: fleet.token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: fleetGridHtml(fleet) }),
  });
}

// Pull the assistant's last text message out of the session transcript (JSONL).
export function lastAssistantText(transcriptPath) {
  try {
    const lines = readFileSync(transcriptPath, "utf8").trim().split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      let entry;
      try { entry = JSON.parse(lines[i]); } catch { continue; }
      if (entry.type !== "assistant") continue;
      const content = entry.message?.content;
      if (typeof content === "string" && content.trim()) return content;
      if (Array.isArray(content)) {
        const texts = content.filter((b) => b.type === "text" && b.text?.trim());
        if (texts.length) return texts.map((b) => b.text).join("\n");
      }
    }
  } catch {}
  return "";
}

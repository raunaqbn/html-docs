// Shared helpers for the Session Canvas hooks.
// Hooks must never disturb the session: every export swallows network errors
// and every fetch carries a hard timeout.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";

export const API_BASE = process.env.CANVAS_API_BASE || "https://www.html-docs.com";
export const SLOTS = ["status", "plan", "activity", "diff", "stage", "debrief"];
export const AGENT_NAME = "Session Canvas";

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

export function saveState(dir, sessionId, state) {
  mkdirSync(stateDir(dir), { recursive: true });
  writeFileSync(statePath(dir, sessionId), JSON.stringify(state, null, 2));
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

export async function patchRegion(state, slot, html) {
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

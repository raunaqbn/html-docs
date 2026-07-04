// PostToolUse hook — keep the canvas activity feed, plan rail, and diff meter fresh.
// Always exits 0; a canvas failure must never disturb the session.

import { readFileSync } from "node:fs";
import {
  chatHtml, consumeComments, esc, fetchFreshComments, git, loadState, nowTime,
  patchRegionThrottled, projectDir, readStdinJson, saveState, updateFleet,
} from "./canvas-lib.mjs";

const FEED_CAP = 15;
const COMMENT_POLL_MS = 15000;
const FLEET_MS = 10000;

function summarize(tool, input = {}) {
  const base = (p) => (p ? String(p).split("/").pop() : "");
  switch (tool) {
    case "Bash": {
      const cmd = String(input.command || "").replace(/\s+/g, " ").trim();
      return cmd.length > 54 ? `${cmd.slice(0, 54)}…` : cmd;
    }
    case "Edit":
    case "Write":
    case "Read":
    case "NotebookEdit":
      return base(input.file_path || input.notebook_path);
    case "Grep":
      return input.pattern ? `"${String(input.pattern).slice(0, 40)}"` : "";
    case "Glob":
      return input.pattern || "";
    case "Agent":
    case "Task":
      return input.description || "";
    case "TodoWrite":
      return `plan updated (${(input.todos || []).length} items)`;
    case "TaskCreate":
      return input.subject || "";
    case "TaskUpdate":
      return `#${input.taskId || "?"} → ${input.status || "updated"}`;
    case "WebFetch":
    case "WebSearch":
      return String(input.url || input.query || "").slice(0, 50);
    default:
      return "";
  }
}

function feedHtml(activity) {
  const rows = activity
    .map((a) => `<div><span class="t">${esc(a.t)}</span> <span class="tool">${esc(a.tool)}</span> ${esc(a.detail)}</div>`)
    .join("");
  return `<div class="cv-feed">${rows}</div>`;
}

function planHtmlFromTodos(todos) {
  const cls = { completed: "done", in_progress: "doing", pending: "todo" };
  const items = todos
    .map((t) => `<li class="${cls[t.status] || "todo"}">${esc(t.content || t.subject || "")}</li>`)
    .join("");
  return `<ul class="cv-plan">${items}</ul>`;
}

function planHtmlFromTasks(tasks) {
  const order = { in_progress: 0, pending: 1, completed: 2 };
  const cls = { completed: "done", in_progress: "doing", pending: "todo" };
  const items = Object.values(tasks)
    .sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3))
    .map((t) => `<li class="${cls[t.status] || "todo"}">${esc(t.subject)}</li>`)
    .join("");
  return items ? `<ul class="cv-plan">${items}</ul>` : "";
}

// Simple markdown → HTML for plan files (headings, bold, italic, lists, code blocks)
function mdToHtml(md) {
  const lines = md.split("\n");
  const out = [];
  let inCode = false;
  let inList = false;

  for (const raw of lines) {
    if (raw.startsWith("```")) {
      if (inList) { out.push("</ul>"); inList = false; }
      if (inCode) { out.push("</code></pre>"); inCode = false; }
      else { out.push("<pre><code>"); inCode = true; }
      continue;
    }
    if (inCode) { out.push(esc(raw)); continue; }

    const line = raw
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/`(.+?)`/g, "<code>$1</code>");

    if (/^### /.test(raw)) {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<h4>${line.slice(4)}</h4>`);
    } else if (/^## /.test(raw)) {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<h3>${line.slice(3)}</h3>`);
    } else if (/^# /.test(raw)) {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<h2>${line.slice(2)}</h2>`);
    } else if (/^[-*] /.test(raw)) {
      if (!inList) { out.push("<ul>"); inList = true; }
      out.push(`<li>${line.slice(2)}</li>`);
    } else if (raw.trim() === "") {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push("");
    } else {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<p>${line}</p>`);
    }
  }
  if (inList) out.push("</ul>");
  if (inCode) out.push("</code></pre>");
  return out.join("\n");
}

function planFileHtml(filePath) {
  try {
    const md = readFileSync(filePath, "utf8");
    const name = filePath.split("/").pop().replace(".md", "");
    return `<div class="cv-plan-doc"><p class="cv-eyebrow">Plan · ${esc(name)}</p>${mdToHtml(md)}</div>`;
  } catch {
    return "";
  }
}

function diffHtml(shortstat) {
  // "3 files changed, 184 insertions(+), 52 deletions(-)"
  if (!shortstat) return `<p class="cv-diff">working tree clean</p>`;
  const files = shortstat.match(/(\d+) files? changed/)?.[1] || "0";
  const add = shortstat.match(/(\d+) insertions?/)?.[1] || "0";
  const del = shortstat.match(/(\d+) deletions?/)?.[1] || "0";
  return `<p class="cv-diff">${esc(files)} files · <span class="add">+${esc(add)}</span> <span class="del">−${esc(del)}</span></p>`;
}

async function main() {
  if (process.env.CANVAS_DISABLED === "1") return;
  const input = readStdinJson();
  const sessionId = input.session_id;
  if (!sessionId) return;
  const dir = projectDir(input);
  const state = loadState(dir, sessionId);
  if (!state?.docId) return;

  const tool = input.tool_name || "?";
  state.activity = state.activity || [];
  state.activity.push({ t: nowTime(), tool, detail: summarize(tool, input.tool_input) });
  if (state.activity.length > FEED_CAP) state.activity = state.activity.slice(-FEED_CAP);

  const patches = [patchRegionThrottled(state, "activity", feedHtml(state.activity))];

  if (tool === "TodoWrite" && Array.isArray(input.tool_input?.todos)) {
    patches.push(patchRegionThrottled(state, "plan", planHtmlFromTodos(input.tool_input.todos), 0));
  } else if (tool === "TaskCreate" || tool === "TaskUpdate") {
    state.tasks = state.tasks || {};
    if (tool === "TaskCreate") {
      // tool output usually reads "Task #N created successfully: <subject>"
      const id = String(input.tool_output ?? input.tool_response ?? "").match(/#(\d+)/)?.[1]
        || `t${Object.keys(state.tasks).length + 1}`;
      state.tasks[id] = { subject: input.tool_input?.subject || "task", status: "pending" };
    } else {
      const id = String(input.tool_input?.taskId ?? "");
      const t = state.tasks[id];
      if (t) {
        if (input.tool_input?.status === "deleted") delete state.tasks[id];
        else {
          if (input.tool_input?.status) t.status = input.tool_input.status;
          if (input.tool_input?.subject) t.subject = input.tool_input.subject;
        }
      }
    }
    const html = planHtmlFromTasks(state.tasks);
    if (html) patches.push(patchRegionThrottled(state, "plan", html, 0));
  }

  // Mirror plan-mode files (.claude/plans/*.md) into the stage region.
  if (tool === "Write") {
    const fp = input.tool_input?.file_path || "";
    if (fp.includes(".claude/plans/") && fp.endsWith(".md")) {
      const html = planFileHtml(fp);
      if (html) patches.push(patchRegionThrottled(state, "stage", html, 0));
    }
  }

  if (["Edit", "Write", "NotebookEdit", "Bash"].includes(tool)) {
    const shortstat = git(dir, "diff --shortstat");
    patches.push(patchRegionThrottled(state, "diff", diffHtml(shortstat), 3000));
  }

  // The canvas skill writes the debrief region itself via curl; once it has,
  // the Stop hook must not overwrite it with the auto-stamp.
  if (tool === "Bash" && state.regions?.debrief &&
      String(input.tool_input?.command || "").includes(state.regions.debrief)) {
    state.debriefWritten = true;
  }

  // Mid-turn steering: poll for fresh viewer comments at most every 15s and
  // inject them as context so feedback lands at the next tool call, not the
  // next turn boundary.
  let steering = "";
  if (Date.now() - (state.lastCommentPoll || 0) > COMMENT_POLL_MS) {
    state.lastCommentPoll = Date.now();
    try {
      const fresh = await fetchFreshComments(state);
      if (fresh.length) {
        steering = await consumeComments(state, fresh);
        patches.push(patchRegionThrottled(state, "chat", chatHtml(state), 0));
      }
    } catch {}
  }

  // Refresh this session's Mission Control card (throttled).
  if (Date.now() - (state.lastFleet || 0) > FLEET_MS) {
    state.lastFleet = Date.now();
    const last = state.activity[state.activity.length - 1];
    patches.push(updateFleet(dir, sessionId, {
      status: "working",
      step: `${last.tool} ${last.detail}`.trim(),
    }));
  }

  await Promise.allSettled(patches);
  saveState(dir, sessionId, state);

  if (steering) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PostToolUse",
        additionalContext:
          `Steering feedback just arrived on the Session Canvas:\n${steering}\n` +
          `Adjust course accordingly, reflect any changes on the canvas, and answer on the doc if a reply is needed.`,
      },
    }));
  }
}

main().catch(() => {});

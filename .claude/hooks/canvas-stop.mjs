// Stop hook — the comment-to-steer loop plus the idle/debrief stamp.
// New unresolved human comments on the canvas block the stop and are injected
// as steering; otherwise the canvas is stamped idle with a short debrief line.

import {
  AGENT_NAME, api, esc, git, loadState, nowTime, patchRegion, projectDir,
  readStdinJson, saveState, statusHtml,
} from "./canvas-lib.mjs";

function flatten(comments) {
  const out = [];
  for (const c of comments || []) {
    out.push(c);
    if (Array.isArray(c.replies)) out.push(...flatten(c.replies));
  }
  return out;
}

function describe(state, c) {
  const slot = Object.entries(state.regions || {}).find(([, k]) => k === c.region_key)?.[0];
  const where = slot ? ` on the ${slot} section` : c.region_key ? ` on region ${c.region_key}` : "";
  const anchor = c.selected_text ? ` (anchored to: "${c.selected_text}")` : "";
  return `- ${c.author_name || "Viewer"}${where}${anchor}: ${c.content}`;
}

async function main() {
  if (process.env.CANVAS_DISABLED === "1") return;
  const input = readStdinJson();
  const sessionId = input.session_id;
  if (!sessionId) return;
  const dir = projectDir(input);
  const state = loadState(dir, sessionId);
  if (!state?.docId) return;

  let fresh = [];
  try {
    const res = await api(`/api/v1/docs/${state.docId}/comments?resolved=false`, { token: state.token });
    const seen = new Set(state.seen || []);
    // Consume everything except our own acks/replies — humans have agent_name
    // null, and comments from *other* agents are legitimate steering too.
    fresh = flatten(res.comments).filter((c) => c.agent_name !== AGENT_NAME && !seen.has(c.id));
  } catch {
    fresh = [];
  }

  if (fresh.length > 0) {
    state.seen = [...(state.seen || []), ...fresh.map((c) => c.id)];
    saveState(dir, sessionId, state);

    // Ack: resolve consumed threads so the doc shows they were picked up.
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
    await patchRegion(state, "status", statusHtml("working", "working", `steering feedback received ${nowTime()}`)).catch(() => {});

    process.stdout.write(JSON.stringify({
      decision: "block",
      reason:
        `Steering feedback arrived on the Session Canvas (${state.url}):\n` +
        fresh.map((c) => describe(state, c)).join("\n") +
        `\nAddress this feedback now. Update the canvas stage/debrief regions to reflect what you change, and reply on the doc if a comment needs an answer (POST /api/v1/docs/${state.docId}/comments with x-doc-token and x-agent-name headers, parent_id set to the comment id).`,
    }));
    return;
  }

  // No feedback — stamp idle + debrief line.
  const shortstat = git(dir, "diff --shortstat") || "working tree clean";
  const events = (state.activity || []).length;
  const patches = [
    patchRegion(state, "status", statusHtml("idle", "idle", `awaiting input · last active ${nowTime()}`)),
  ];
  if (!state.debriefWritten) {
    patches.push(patchRegion(
      state,
      "debrief",
      `<p style="font-size:13.5px;color:#55514B">Turn ended ${new Date().toISOString().slice(0, 16).replace("T", " ")} · ${esc(shortstat)} · ${events} recent tool events. Comment anywhere on this page to steer the next turn.</p>`
    ));
  }
  await Promise.allSettled(patches);
  saveState(dir, sessionId, state);
}

main().catch(() => {});

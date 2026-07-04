// Stop hook — the comment-to-steer loop plus the idle/debrief stamp and the
// conversation mirror (Claude's final message lands in the chat region).
// New unresolved viewer comments block the stop and are injected as steering.

import {
  chatHtml, consumeComments, consumeLocalSteering, esc, fetchFreshComments,
  fetchLocalSteering, git, lastAssistantText, loadState, nowTime, patchRegion,
  projectDir, pushChat, readStdinJson, saveState, statusHtml, updateFleet,
} from "./canvas-lib.mjs";

async function main() {
  if (process.env.CANVAS_DISABLED === "1") return;
  const input = readStdinJson();
  const sessionId = input.session_id;
  if (!sessionId) return;
  const dir = projectDir(input);
  const state = loadState(dir, sessionId);
  if (!state?.docId) return;

  // Mirror the assistant's final message into the conversation.
  if (input.transcript_path) {
    const reply = lastAssistantText(input.transcript_path);
    if (reply && reply !== state.lastMirroredReply) {
      state.lastMirroredReply = reply;
      pushChat(state, "claude", reply);
    }
  }

  let fresh = [];
  try {
    fresh = await fetchFreshComments(state);
  } catch {
    fresh = [];
  }
  let local = [];
  try {
    local = fetchLocalSteering(dir, state);
  } catch {
    local = [];
  }

  if (fresh.length > 0 || local.length > 0) {
    const parts = [];
    if (local.length) parts.push(consumeLocalSteering(state, local));
    if (fresh.length) parts.push(await consumeComments(state, fresh));
    const steering = parts.join("\n");
    saveState(dir, sessionId, state);
    await Promise.allSettled([
      patchRegion(state, "chat", chatHtml(state)),
      patchRegion(state, "status", statusHtml("working", "working", `steering feedback received ${nowTime()}`)),
      updateFleet(dir, sessionId, { status: "working", step: "addressing canvas feedback" }),
    ]);

    process.stdout.write(JSON.stringify({
      decision: "block",
      reason:
        `Steering feedback arrived on the Session Canvas (${state.url}):\n${steering}\n` +
        `Address this feedback now. Update the canvas stage/debrief regions to reflect what you change, and reply on the doc if a comment needs an answer (POST /api/v1/docs/${state.docId}/comments with x-doc-token and x-agent-name headers, parent_id set to the comment id).`,
    }));
    return;
  }

  // No feedback — stamp idle + auto debrief (unless the session wrote its own).
  const shortstat = git(dir, "diff --shortstat") || "working tree clean";
  const events = (state.activity || []).length;
  const patches = [
    patchRegion(state, "chat", chatHtml(state)),
    patchRegion(state, "status", statusHtml("idle", "idle", `awaiting input · last active ${nowTime()}`)),
    updateFleet(dir, sessionId, { status: "idle", step: "awaiting input" }),
  ];
  if (!state.debriefWritten) {
    const ts = new Date().toISOString().slice(0, 16).replace("T", " ");
    const tools = (state.activity || []).map((a) => a.tool).filter(Boolean);
    const uniq = [...new Set(tools)];
    patches.push(patchRegion(
      state,
      "debrief",
      `<div class="cv-debrief">` +
      `<h4>Turn ended ${esc(ts)}</h4>` +
      `<p>${esc(shortstat)}</p>` +
      (uniq.length ? `<p>Tools: ${uniq.map(esc).join(", ")}</p>` : "") +
      `<p style="color:var(--ink-3,#8A857C);font-size:12px">Use the composer to steer the next turn.</p>` +
      `</div>`
    ));
  }
  await Promise.allSettled(patches);
  saveState(dir, sessionId, state);
}

main().catch(() => {});

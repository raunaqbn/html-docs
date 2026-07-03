// UserPromptSubmit hook — mirror the terminal prompt into the canvas
// conversation and flip the status back to working.

import {
  chatHtml, loadState, nowTime, patchRegion, projectDir, pushChat,
  readStdinJson, saveState, statusHtml, updateFleet,
} from "./canvas-lib.mjs";

async function main() {
  if (process.env.CANVAS_DISABLED === "1") return;
  const input = readStdinJson();
  const sessionId = input.session_id;
  if (!sessionId || !input.prompt) return;
  const dir = projectDir(input);
  const state = loadState(dir, sessionId);
  if (!state?.docId) return;

  pushChat(state, "you", input.prompt);
  saveState(dir, sessionId, state);
  await Promise.allSettled([
    patchRegion(state, "chat", chatHtml(state)),
    patchRegion(state, "status", statusHtml("working", "working", `new prompt ${nowTime()}`)),
    updateFleet(dir, sessionId, { status: "working", step: `prompt: ${input.prompt.slice(0, 60)}` }),
  ]);
}

main().catch(() => {});

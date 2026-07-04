// UserPromptSubmit hook — mirror the terminal prompt into the canvas
// conversation, flip the status back to working, and drain any steering
// messages queued while the session sat idle (no other hook fires until
// the user types, so this is where idle-queued desktop messages deliver).

import {
  chatHtml, consumeLocalSteering, fetchLocalSteering, loadState, nowTime,
  patchRegion, projectDir, pushChat, readStdinJson, saveState, statusHtml,
  updateFleet,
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

  let steering = "";
  try {
    const local = fetchLocalSteering(dir, state);
    if (local.length) steering = consumeLocalSteering(state, local);
  } catch {}

  saveState(dir, sessionId, state);
  await Promise.allSettled([
    patchRegion(state, "chat", chatHtml(state)),
    patchRegion(state, "status", statusHtml("working", "working", `new prompt ${nowTime()}`)),
    updateFleet(dir, sessionId, { status: "working", step: `prompt: ${input.prompt.slice(0, 60)}` }),
  ]);

  if (steering) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "UserPromptSubmit",
        additionalContext:
          `Steering feedback arrived from the desktop app while this session was idle:\n${steering}\n` +
          `Take it into account alongside the user's prompt, and reflect any course changes on the canvas.`,
      },
    }));
  }
}

main().catch(() => {});

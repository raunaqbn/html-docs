#!/usr/bin/env node
// npx @html-docs/canvas init
// Installs the Session Canvas hooks + templates into the current repo's
// .claude/ directory and registers hooks only for the local user.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, appendFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TEMPLATES = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "templates");
const args = process.argv.slice(2);
const cmd = args[0];
const force = args.includes("--force");

if (cmd !== "init" || args.slice(1).some((arg) => arg !== "--force")) {
  console.log("Usage: npx @html-docs/canvas init [--force]");
  console.log("Canvas shares prompts, replies and activity. Anyone with the link can view and steer your session.");
  process.exit(!args.length || cmd === "--help" || cmd === "-h" ? 0 : 1);
}

const target = process.cwd();
const claudeDir = path.join(target, ".claude");
const copied = [];
const skipped = [];

function install(srcDir, destDir) {
  mkdirSync(destDir, { recursive: true });
  for (const name of readdirSync(srcDir)) {
    const src = path.join(srcDir, name);
    const dest = path.join(destDir, name);
    if (existsSync(dest) && !force) {
      skipped.push(path.relative(target, dest));
      continue;
    }
    copyFileSync(src, dest);
    copied.push(path.relative(target, dest));
  }
}

install(path.join(TEMPLATES, "hooks"), path.join(claudeDir, "hooks"));
install(path.join(TEMPLATES, "canvas"), path.join(claudeDir, "canvas"));
install(path.join(TEMPLATES, "skills", "canvas"), path.join(claudeDir, "skills", "canvas"));

// Keep session sharing a choice for each contributor.
const settingsPath = path.join(claudeDir, "settings.local.json");
let settings = {};
if (existsSync(settingsPath)) {
  try {
    settings = JSON.parse(readFileSync(settingsPath, "utf8"));
  } catch {
    console.error(`✗ ${settingsPath} exists but is not valid JSON — fix it and re-run.`);
    process.exit(1);
  }
}
settings.hooks = settings.hooks || {};

const HOOK_DEFS = {
  SessionStart: { matcher: "startup|resume|clear|compact", script: "canvas-start.mjs", timeout: 15 },
  UserPromptSubmit: { script: "canvas-prompt.mjs", timeout: 10 },
  PostToolUse: { matcher: "*", script: "canvas-activity.mjs", timeout: 10 },
  Stop: { script: "canvas-stop.mjs", timeout: 15 },
};

let settingsChanged = false;
for (const [event, def] of Object.entries(HOOK_DEFS)) {
  const entries = (settings.hooks[event] = settings.hooks[event] || []);
  const already = entries.some((e) =>
    (e.hooks || []).some((h) => typeof h.command === "string" && h.command.includes(def.script))
  );
  if (already) continue;
  const entry = {
    ...(def.matcher ? { matcher: def.matcher } : {}),
    hooks: [
      {
        type: "command",
        command: `node "$CLAUDE_PROJECT_DIR/.claude/hooks/${def.script}"`,
        timeout: def.timeout,
      },
    ],
  };
  entries.push(entry);
  settingsChanged = true;
}
if (settingsChanged) writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + "\n");

// ---- gitignore the per-session state (holds doc tokens) ----
const gitignorePath = path.join(target, ".gitignore");
const ignoreLines = [".claude/settings.local.json", ".claude/canvas/state/", ".claude/canvas/fleet.json", ".claude/canvas/steering/"];
const current = existsSync(gitignorePath) ? readFileSync(gitignorePath, "utf8") : "";
const existingRules = new Set(current.split(/\r?\n/));
const missing = ignoreLines.filter((l) => !existingRules.has(l));
if (missing.length) {
  appendFileSync(gitignorePath, `\n# Session Canvas state (doc tokens)\n${missing.join("\n")}\n`);
}

// ---- report ----
console.log("Session Canvas installed.\n");
if (copied.length) console.log(`  added:   ${copied.join("\n           ")}`);
if (skipped.length) console.log(`  skipped: ${skipped.join("\n           ")} (already exist — use --force to overwrite)`);
console.log(`  hooks:   ${settingsChanged ? "merged into" : "already configured in"} .claude/settings.local.json`);
if (missing.length) console.log(`  git:     added ${missing.join(", ")} to .gitignore`);
console.log(`
Next steps:
  Canvas shares prompts, replies and activity. Anyone with the link can view and steer your session.
  1. Start a Claude Code session in this repo — approve the new hooks when prompted.
  2. The canvas URL prints at session start (plus a Mission Control board for all sessions).
  3. Open it anywhere; type in the composer to steer. Set CANVAS_DISABLED=1 to opt out.
`);

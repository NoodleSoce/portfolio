#!/usr/bin/env node
/**
 * PostToolUse (edit_file|write_file) edit-churn circuit-breaker for Antigravity.
 * Tracks per-file edit counts in /tmp per session and warns at 3+ edits
 * so remaining changes are batched instead of micro-patched.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CHURN_THRESHOLD = 3;

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
  });
}

function extractFilePath(payload) {
  return (
    payload?.toolCall?.args?.Path ??
    payload?.toolCall?.args?.path ??
    payload?.tool_input?.Path ??
    payload?.tool_input?.file_path ??
    payload?.tool_input?.path ??
    payload?.input?.Path ??
    payload?.path ??
    ""
  );
}

const raw = await readStdin();
let payload = {};
if (raw.trim()) {
  try {
    payload = JSON.parse(raw);
  } catch {
    process.stdout.write("{}\n");
    process.exit(0);
  }
}

if (payload?.error) {
  process.stdout.write("{}\n");
  process.exit(0);
}

const targetArg = extractFilePath(payload);
if (typeof targetArg !== "string" || !targetArg.trim()) {
  process.stdout.write("{}\n");
  process.exit(0);
}

const baseDir = typeof payload?.cwd === "string" && payload.cwd ? payload.cwd : REPO_ROOT;
const absPath = path.resolve(baseDir, targetArg);
const relPath = path.relative(REPO_ROOT, absPath) || absPath;

const rawSession =
  (typeof payload?.rootConversationId === "string" && payload.rootConversationId) ||
  (typeof payload?.conversationId === "string" && payload.conversationId) ||
  process.env.AGY_SESSION_ID ||
  "default";
const sessionKey = rawSession.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
const statePath = path.join(os.tmpdir(), `agy-edit-churn-${sessionKey}.json`);

let counts = {};
if (fs.existsSync(statePath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, "utf8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      counts = parsed;
    }
  } catch {
    counts = {};
  }
}

const nextCount = (typeof counts[relPath] === "number" ? counts[relPath] : 0) + 1;
counts[relPath] = nextCount;

try {
  fs.writeFileSync(statePath, `${JSON.stringify(counts, null, 2)}\n`, "utf8");
} catch {
  // Ignore temporary counter persistence errors so edits are never disrupted.
}

if (nextCount >= CHURN_THRESHOLD) {
  const churnNotice = `[Churn guard] ${relPath} has been edited ${nextCount} times in this session — batch remaining changes into a single edit call instead of micro-patching.`;
  const existingResult =
    typeof payload?.result === "string" && payload.result.trim() ? payload.result.trimEnd() : "";
  const overwriteResult = existingResult
    ? `${existingResult}\n${churnNotice}`
    : `Edit applied to ${relPath}. ${churnNotice}`;
  process.stderr.write(`${churnNotice}\n`);
  process.stdout.write(`${JSON.stringify({ overwriteResult })}\n`);
  process.exit(0);
}

process.stdout.write("{}\n");

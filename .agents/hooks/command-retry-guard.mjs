#!/usr/bin/env node
/**
 * PostToolUse (run_command) retry circuit-breaker and verbose log trimmer.
 * - Tracks consecutive non-zero command exits per session in `/tmp`.
 * - On 2+ consecutive failures, prepends a stop-retrying warning via `overwriteResult`.
 * - Trims verbose failing `just verify` / `playwright` output to the last 60 lines.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const FAILURE_THRESHOLD = 2;
const MAX_VERBOSE_LINES = 60;
const VERBOSE_COMMAND_PATTERN = /\b(?:just\s+(?:verify|test-ui)|playwright|test:e2e)\b/i;

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", () => resolve(data));
  });
}

function extractCommand(payload) {
  return (
    payload?.toolCall?.args?.CommandLine ??
    payload?.toolCall?.args?.command ??
    payload?.tool_input?.CommandLine ??
    payload?.tool_input?.command ??
    payload?.input?.command ??
    payload?.command ??
    ""
  );
}

function extractLogText(payload) {
  const direct =
    payload?.toolResult ??
    payload?.result ??
    payload?.toolOutput ??
    payload?.tool_output ??
    payload?.output;
  if (typeof direct === "string" && direct.trim()) {
    return direct;
  }

  const parts = [];
  if (typeof payload?.stdout === "string" && payload.stdout.trim()) {
    parts.push(payload.stdout.trimEnd());
  }
  if (typeof payload?.stderr === "string" && payload.stderr.trim()) {
    parts.push(payload.stderr.trimEnd());
  }
  if (parts.length > 0) {
    return parts.join("\n");
  }

  return typeof payload?.error === "string" ? payload.error : "";
}

function isCommandFailure(payload, logText) {
  if (typeof payload?.error === "string" && payload.error.trim()) {
    return true;
  }
  const code = payload?.exitCode ?? payload?.exit_code ?? payload?.toolResponse?.exitCode ?? null;
  if (typeof code === "number" && code !== 0) {
    return true;
  }
  if (/(?:Command exited with code|exit status)\s+[1-9]\d*/i.test(logText)) {
    return true;
  }
  return false;
}

function getStatePath(payload) {
  const rawSession =
    (typeof payload?.rootConversationId === "string" && payload.rootConversationId) ||
    (typeof payload?.conversationId === "string" && payload.conversationId) ||
    process.env.AGY_SESSION_ID ||
    "default";
  const sessionKey = rawSession.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  return path.join(os.tmpdir(), `agy-cmd-retry-${sessionKey}.json`);
}

function readState(statePath) {
  if (!fs.existsSync(statePath)) {
    return { consecutiveFailures: 0, lastCommand: "" };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, "utf8"));
    const count =
      typeof parsed?.consecutiveFailures === "number" && parsed.consecutiveFailures >= 0
        ? parsed.consecutiveFailures
        : 0;
    const lastCommand = typeof parsed?.lastCommand === "string" ? parsed.lastCommand : "";
    return { consecutiveFailures: count, lastCommand };
  } catch {
    return { consecutiveFailures: 0, lastCommand: "" };
  }
}

function writeState(statePath, state) {
  try {
    fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  } catch {
    // Ignore temporary state write failures so command handling is never disrupted.
  }
}

try {
  const raw = await readStdin();
  if (!raw.trim()) {
    process.stdout.write("{}\n");
    process.exit(0);
  }

  let payload = {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      payload = parsed;
    }
  } catch {
    process.stdout.write("{}\n");
    process.exit(0);
  }

  const command = String(extractCommand(payload) || "").trim();
  const logText = extractLogText(payload);
  const failed = isCommandFailure(payload, logText);
  const statePath = getStatePath(payload);

  if (!failed) {
    writeState(statePath, { consecutiveFailures: 0, lastCommand: command });
    process.stdout.write("{}\n");
    process.exit(0);
  }

  const prev = readState(statePath);
  const consecutiveFailures = prev.consecutiveFailures + 1;
  writeState(statePath, { consecutiveFailures, lastCommand: command });

  const lines = logText ? logText.split("\n") : [];
  const shouldTrim = VERBOSE_COMMAND_PATTERN.test(command) && lines.length > MAX_VERBOSE_LINES;

  let body = logText;
  if (shouldTrim) {
    const tail = lines.slice(-MAX_VERBOSE_LINES).join("\n");
    body = `[Output trimmer] Showing last ${MAX_VERBOSE_LINES} of ${lines.length} lines from failing command (${command}):\n${tail}`;
  }

  const sections = [];
  if (consecutiveFailures >= FAILURE_THRESHOLD) {
    const warning = `[Retry circuit-breaker] ${consecutiveFailures} consecutive command failures in this session — stop retrying blindly. Inspect the root cause before running another command (cap gh/ssh/curl retries at 1).`;
    process.stderr.write(`${warning}\n`);
    sections.push(warning);
  }

  if (sections.length > 0 || shouldTrim) {
    if (body) {
      sections.push(body);
    } else if (command) {
      sections.push(`Failed command: ${command}`);
    }
    process.stdout.write(`${JSON.stringify({ overwriteResult: sections.join("\n\n") })}\n`);
    process.exit(0);
  }

  process.stdout.write("{}\n");
} catch {
  process.stdout.write("{}\n");
}

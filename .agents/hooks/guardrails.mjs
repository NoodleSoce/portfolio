#!/usr/bin/env node
/**
 * Fail-closed PreToolUse guardrail hook for Antigravity.
 * Reads tool payload JSON from stdin and denies forbidden human-only Git/deploy
 * commands, direct commits on `main`, and `.env` secret access (shell or read_file).
 * Fails closed (`{"decision": "deny"}`) on unexpected internal errors or malformed JSON.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const ENV_SECRET_PATTERN =
  /(?:^|[\s"'=/\\])\.env(?:\.(?!example(?=$|[\s"'/\\]))[\w.-]+)?(?=$|[\s"'/\\])/i;

const FORBIDDEN_PATTERNS = [
  {
    pattern: /\bgit\s+push\b/i,
    reason: "git push is strictly human-only.",
  },
  {
    pattern: /\bgit\s+reset\s+--hard\b/i,
    reason: "git reset --hard is strictly human-only.",
  },
  {
    pattern: /\bgit\s+checkout\s+--\s+\./i,
    reason: "git checkout -- . is strictly human-only.",
  },
  {
    pattern: /\bgit\s+clean\s+-[a-z]*f/i,
    reason: "git clean -f is strictly human-only.",
  },
  {
    pattern: /\bgit\s+rebase\s+-[a-z]*i/i,
    reason: "Interactive git rebase is strictly human-only.",
  },
  {
    pattern: /\bgit\s+add\s+-[a-z]*f/i,
    reason: "git add -f on ignored files is forbidden.",
  },
  {
    pattern: /\bjust\s+(push|ship)\b/i,
    reason: "just push and just ship are strictly human-only.",
  },
  {
    pattern: /\bwrangler\s+deploy\b/i,
    reason: "wrangler deploy is strictly human-only.",
  },
  {
    pattern: ENV_SECRET_PATTERN,
    reason: "Direct access to .env secret files is blocked.",
  },
];

function allow() {
  process.stdout.write(`${JSON.stringify({ decision: "allow" })}\n`);
  process.exit(0);
}

function deny(reason) {
  process.stdout.write(`${JSON.stringify({ decision: "deny", reason })}\n`);
  process.exit(0);
}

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

function extractFilePath(payload) {
  return (
    payload?.toolCall?.args?.Path ??
    payload?.toolCall?.args?.path ??
    payload?.tool_input?.Path ??
    payload?.tool_input?.file_path ??
    payload?.tool_input?.path ??
    payload?.input?.Path ??
    payload?.input?.path ??
    payload?.path ??
    ""
  );
}

function getCurrentBranch(cwd) {
  try {
    return execFileSync("git", ["branch", "--show-current"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

try {
  const raw = await readStdin();
  let payload = {};

  if (raw.trim()) {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Hook payload must be a JSON object.");
    }
    payload = parsed;
  }

  const filePath = extractFilePath(payload);
  if (typeof filePath === "string" && filePath.trim()) {
    const normalizedPath = filePath.replaceAll("\\", "/");
    if (ENV_SECRET_PATTERN.test(normalizedPath)) {
      deny("Direct access to .env secret files is blocked.");
    }
  }

  const command = extractCommand(payload);
  if (typeof command === "string" && command.trim()) {
    for (const { pattern, reason } of FORBIDDEN_PATTERNS) {
      if (pattern.test(command)) {
        deny(reason);
      }
    }

    const repoDir =
      typeof payload?.cwd === "string" && payload.cwd.trim() ? payload.cwd.trim() : REPO_ROOT;
    if (/\bgit\s+commit\b/i.test(command) && getCurrentBranch(repoDir) === "main") {
      deny("Committing directly on main is strictly human-only. Create a feature branch first.");
    }
  }

  allow();
} catch {
  deny("Guardrails hook encountered an internal error; blocking as safety fail-closed.");
}

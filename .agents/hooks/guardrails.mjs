#!/usr/bin/env node
/**
 * Fail-closed PreToolUse guardrail hook for Antigravity.
 * Reads tool payload JSON from stdin and denies forbidden human-only Git/deploy
 * commands, direct commits on `main`, and `.env` secret access.
 */
import { execFileSync } from "node:child_process";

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
    pattern: /(?:^|[\s"'=/])\.env(?:\.(?!example\b)[\w.-]+)?(?=$|[\s"'/])/i,
    reason: "Direct access to .env secret files is blocked.",
  },
];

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
  });
}

function getCurrentBranch() {
  try {
    return execFileSync("git", ["branch", "--show-current"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

const raw = await readStdin();
let command = raw;

if (raw.trim()) {
  try {
    const parsed = JSON.parse(raw);
    command =
      parsed?.tool_input?.command ??
      parsed?.tool_input?.CommandLine ??
      parsed?.input?.command ??
      parsed?.command ??
      raw;
  } catch {
    command = raw;
  }
}

if (typeof command === "string") {
  for (const { pattern, reason } of FORBIDDEN_PATTERNS) {
    if (pattern.test(command)) {
      deny(reason);
    }
  }

  if (/\bgit\s+commit\b/i.test(command) && getCurrentBranch() === "main") {
    deny("Committing directly on main is strictly human-only. Create a feature branch first.");
  }
}

process.stdout.write("{}\n");

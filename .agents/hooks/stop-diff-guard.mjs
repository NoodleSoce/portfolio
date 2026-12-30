#!/usr/bin/env node
/**
 * Stop hook for Antigravity.
 * Scans newly added lines in `git diff --unified=0 -- src/` (and staged changes)
 * and blocks completion if empty `catch {}` blocks or `TODO`/`FIXME` markers were added.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const EMPTY_CATCH_SINGLE = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/;
const EMPTY_CATCH_OPEN = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*$/;
const CLOSING_BRACE_ONLY = /^\s*\}\s*;?\s*$/;
const TODO_FIXME = /\b(?:TODO|FIXME)\b/;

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

function runGitDiff(cwd, extraArgs) {
  try {
    return execFileSync("git", ["diff", ...extraArgs, "--unified=0", "--", "src/"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return "";
  }
}

function scanDiff(diffText, findings) {
  if (!diffText) return;
  let currentFile = "";
  let lineNum = 0;
  let pendingCatchLine = 0;

  for (const rawLine of diffText.split("\n")) {
    if (rawLine.startsWith("+++ b/")) {
      currentFile = rawLine.slice(6);
      pendingCatchLine = 0;
      continue;
    }
    if (rawLine.startsWith("@@ ")) {
      const match = /\+(\d+)/.exec(rawLine);
      lineNum = match ? Number(match[1]) : 0;
      pendingCatchLine = 0;
      continue;
    }
    if (!rawLine.startsWith("+") || rawLine.startsWith("+++")) {
      pendingCatchLine = 0;
      continue;
    }

    const code = rawLine.slice(1);
    if (pendingCatchLine > 0 && CLOSING_BRACE_ONLY.test(code)) {
      findings.add(`${currentFile}:${pendingCatchLine} — empty catch block`);
    }
    pendingCatchLine = EMPTY_CATCH_OPEN.test(code) ? lineNum : 0;

    if (EMPTY_CATCH_SINGLE.test(code)) {
      findings.add(`${currentFile}:${lineNum} — empty catch block`);
    }
    if (TODO_FIXME.test(code)) {
      findings.add(`${currentFile}:${lineNum} — TODO/FIXME marker`);
    }

    lineNum += 1;
  }
}

const raw = await readStdin();
let payload = {};
if (raw.trim()) {
  try {
    payload = JSON.parse(raw);
  } catch {
    payload = {};
  }
}

if (
  payload?.terminationReason === "USER_CANCELED" ||
  payload?.continuationActive === true ||
  payload?.fullyIdle === false
) {
  process.stdout.write("{}\n");
  process.exit(0);
}

const repoDir = typeof payload?.cwd === "string" && payload.cwd ? payload.cwd : REPO_ROOT;
const findings = new Set();
scanDiff(runGitDiff(repoDir, []), findings);
scanDiff(runGitDiff(repoDir, ["--cached"]), findings);

if (findings.size > 0) {
  const details = [...findings].join("\n- ");
  const reason = `Stop guard blocked completion: newly added lines in src/ contain forbidden empty catch blocks or TODO/FIXME markers:\n- ${details}\nFix or remove them before finishing.`;
  process.stderr.write(`${reason}\n`);
  process.stdout.write(`${JSON.stringify({ decision: "continue", reason })}\n`);
  process.exit(0);
}

process.stdout.write("{}\n");

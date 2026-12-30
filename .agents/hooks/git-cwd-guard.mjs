#!/usr/bin/env node
/**
 * Fail-safe PreToolUse (run_command) Git worktree CWD guard for Antigravity.
 * Denies `git` invocations running outside a `.git` worktree unless `-C`
 * (or `--git-dir` / `--work-tree`) is passed, or an earlier `cd` targets a worktree.
 * Always emits `{"decision": "allow"}` on allow and on unexpected errors.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const NON_WORKTREE_GIT_SUBCOMMANDS = new Set([
  "clone",
  "init",
  "version",
  "help",
  "--version",
  "-v",
]);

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

function isInsideGitWorktree(startDir) {
  let current = path.resolve(startDir);
  while (true) {
    if (fs.existsSync(path.join(current, ".git"))) {
      return true;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return false;
    }
    current = parent;
  }
}

function stripLeadingEnvAssignments(segment) {
  let rest = segment.trim();
  while (/^[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|[^\s]+)\s+/.test(rest)) {
    rest = rest.replace(/^[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|[^\s]+)\s+/, "");
  }
  return rest;
}

function stripQuotes(token) {
  if (
    (token.startsWith('"') && token.endsWith('"')) ||
    (token.startsWith("'") && token.endsWith("'"))
  ) {
    return token.slice(1, -1);
  }
  return token;
}

function gitInvocationNeedsWorktree(gitRest) {
  const tokens = gitRest.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (
      tok === "-C" ||
      tok.startsWith("-C") ||
      tok === "--git-dir" ||
      tok.startsWith("--git-dir=") ||
      tok === "--work-tree" ||
      tok.startsWith("--work-tree=")
    ) {
      return false;
    }
    if (tok === "-c" || tok === "--config-env") {
      i += 1;
      continue;
    }
    if (!tok.startsWith("-")) {
      return !NON_WORKTREE_GIT_SUBCOMMANDS.has(tok);
    }
    if (NON_WORKTREE_GIT_SUBCOMMANDS.has(tok)) {
      return false;
    }
  }
  return false;
}

try {
  const raw = await readStdin();
  let payload = {};
  if (raw.trim()) {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      payload = parsed;
    }
  }

  const command = extractCommand(payload);
  if (typeof command !== "string" || !command.trim()) {
    allow();
  }

  let effectiveCwd =
    typeof payload?.cwd === "string" && payload.cwd.trim() ? payload.cwd.trim() : process.cwd();

  const segments = command.split(/\s*(?:&&|\|\||;|\||\n)\s*/);
  for (const rawSegment of segments) {
    const segment = stripLeadingEnvAssignments(rawSegment);
    if (!segment) continue;

    const cdMatch = /^cd\s+([^\s;|&]+)/.exec(segment);
    if (cdMatch?.[1]) {
      const target = stripQuotes(cdMatch[1]);
      if (target && !target.startsWith("$") && target !== "-") {
        effectiveCwd = path.resolve(effectiveCwd, target);
      }
      continue;
    }

    const gitMatch = /^(?:command\s+)?git(?:\s+(.*))?$/.exec(segment);
    if (!gitMatch) continue;

    const gitArgs = gitMatch[1] ?? "";
    if (!gitInvocationNeedsWorktree(gitArgs)) continue;

    if (!isInsideGitWorktree(effectiveCwd)) {
      deny(
        `Git command blocked outside a .git worktree (cwd: ${effectiveCwd}) without -C. Run from repo root (${REPO_ROOT}) or pass "git -C ${REPO_ROOT} ...".`,
      );
    }
  }

  allow();
} catch {
  allow();
}

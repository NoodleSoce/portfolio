#!/usr/bin/env node
/**
 * SessionStart hook for Antigravity.
 * Injects repo root, active Git branch, and short working-tree status once at startup.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FALLBACK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MAX_STATUS_LINES = 40;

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

function runGit(cwd, args) {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trimEnd();
  } catch {
    return "";
  }
}

try {
  const raw = await readStdin();
  let payload = {};
  if (raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        payload = parsed;
      }
    } catch {
      payload = {};
    }
  }

  const probeDir =
    (typeof payload?.cwd === "string" && payload.cwd.trim()) ||
    (Array.isArray(payload?.workspacePaths) && typeof payload.workspacePaths[0] === "string"
      ? payload.workspacePaths[0]
      : "") ||
    FALLBACK_ROOT;

  const repoRoot = runGit(probeDir, ["rev-parse", "--show-toplevel"]) || FALLBACK_ROOT;
  const branch = runGit(repoRoot, ["branch", "--show-current"]) || "(detached HEAD)";
  const statusRaw = runGit(repoRoot, ["status", "--short"]);
  const statusLines = statusRaw ? statusRaw.split("\n") : [];

  let statusBlock = "(clean)";
  if (statusLines.length > 0) {
    const shown = statusLines.slice(0, MAX_STATUS_LINES);
    const hidden = statusLines.length - shown.length;
    statusBlock = hidden > 0 ? `${shown.join("\n")}\n... (+${hidden} more)` : shown.join("\n");
  }

  const summary = [
    "[SessionStart repo context]",
    `Repo root: ${repoRoot}`,
    `Active branch: ${branch}`,
    `git status --short:\n${statusBlock}`,
  ].join("\n");

  process.stdout.write(
    `${JSON.stringify({
      injectSteps: [
        {
          systemMessage: {
            systemMessage: summary,
          },
        },
      ],
    })}\n`,
  );
} catch {
  process.stdout.write("{}\n");
}

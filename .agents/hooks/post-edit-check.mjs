#!/usr/bin/env node
/**
 * PostToolUse (edit_file|write_file) scoped check hook for Antigravity.
 * - On .ts/.mts/.cts/.astro/.css edits: runs local Biome check on the edited file.
 * - On .typ edits: compiles with pinned @fontsource IBM Plex fonts and short diagnostics.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compileTypst } from "../../scripts/check-typst.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BIOME_EXTENSIONS = new Set([".ts", ".mts", ".cts", ".astro", ".css"]);

function buildOverwriteResult(payload, message) {
  const existingResult =
    typeof payload?.result === "string" && payload.result.trim() ? payload.result.trimEnd() : "";
  return existingResult ? `${existingResult}\n\n${message}` : message;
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
if (!fs.existsSync(absPath)) {
  process.stdout.write("{}\n");
  process.exit(0);
}

const relPath = path.relative(REPO_ROOT, absPath);
const ext = path.extname(absPath).toLowerCase();

if (BIOME_EXTENSIONS.has(ext)) {
  const biomeBin = path.join(REPO_ROOT, "node_modules", ".bin", "biome");
  try {
    execFileSync(biomeBin, ["check", "--max-diagnostics=10", absPath], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    const out =
      err && typeof err === "object"
        ? `${"stdout" in err ? String(err.stdout) : ""}\n${"stderr" in err ? String(err.stderr) : ""}`.trim()
        : String(err);
    const snippet = out.split("\n").slice(0, 30).join("\n");
    process.stderr.write(`[post-edit-check] Biome failed on ${relPath}\n${snippet}\n`);
    process.stdout.write(
      `${JSON.stringify({
        overwriteResult: buildOverwriteResult(
          payload,
          `Edit applied to ${relPath}, but Biome check failed:\n${snippet}`,
        ),
      })}\n`,
    );
    process.exit(0);
  }
} else if (ext === ".typ") {
  const outPdf = path.join(os.tmpdir(), "typst-hook-check.pdf");
  try {
    compileTypst(absPath, outPdf, REPO_ROOT);
  } catch (err) {
    const stderr = err && typeof err === "object" && "stderr" in err ? String(err.stderr) : "";
    const msg = stderr.trim() || (err instanceof Error ? err.message : String(err));
    const snippet = msg.split("\n").slice(0, 20).join("\n");
    process.stderr.write(`[post-edit-check] Typst failed on ${relPath}\n${snippet}\n`);
    process.stdout.write(
      `${JSON.stringify({
        overwriteResult: buildOverwriteResult(
          payload,
          `Edit applied to ${relPath}, but Typst compile failed:\n${snippet}`,
        ),
      })}\n`,
    );
    process.exit(0);
  }
}

process.stdout.write("{}\n");

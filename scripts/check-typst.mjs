#!/usr/bin/env node
/**
 * Compiles a Typst source file with pinned @fontsource IBM Plex fonts
 * (cached in /tmp) using `--diagnostic-format short` for fast, zero-warning checks.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FONT_CACHE_DIR = path.join(os.tmpdir(), "omar-portfolio-typst-fonts");

const FONT_VARIANTS = [
  [400, "normal"],
  [400, "italic"],
  [500, "normal"],
  [600, "normal"],
  [700, "normal"],
  [700, "italic"],
];

function woffToTtf(buf) {
  if (buf.readUInt32BE(0) !== 0x774f4646) {
    throw new Error("Invalid WOFF1 header");
  }
  const flavor = buf.readUInt32BE(4);
  const numTables = buf.readUInt16BE(12);
  const totalSfntSize = buf.readUInt32BE(16);
  const tables = [];
  for (let i = 0; i < numTables; i += 1) {
    const o = 44 + i * 20;
    const tag = buf.readUInt32BE(o);
    const offset = buf.readUInt32BE(o + 4);
    const compLen = buf.readUInt32BE(o + 8);
    const origLen = buf.readUInt32BE(o + 12);
    const origChecksum = buf.readUInt32BE(o + 16);
    const raw = buf.subarray(offset, offset + compLen);
    const data = compLen < origLen ? zlib.inflateSync(raw) : raw;
    if (data.length !== origLen) {
      throw new Error("WOFF table length mismatch");
    }
    tables.push({ tag, origLen, origChecksum, data });
  }
  tables.sort((a, b) => a.tag - b.tag);
  const out = Buffer.alloc(totalSfntSize);
  let maxPow2 = 1;
  let entrySelector = 0;
  while (maxPow2 * 2 <= numTables) {
    maxPow2 *= 2;
    entrySelector += 1;
  }
  const searchRange = maxPow2 * 16;
  out.writeUInt32BE(flavor, 0);
  out.writeUInt16BE(numTables, 4);
  out.writeUInt16BE(searchRange, 6);
  out.writeUInt16BE(entrySelector, 8);
  out.writeUInt16BE(numTables * 16 - searchRange, 10);
  let dataOffset = 12 + numTables * 16;
  tables.forEach((t, i) => {
    const rec = 12 + i * 16;
    out.writeUInt32BE(t.tag, rec);
    out.writeUInt32BE(t.origChecksum, rec + 4);
    out.writeUInt32BE(dataOffset, rec + 8);
    out.writeUInt32BE(t.origLen, rec + 12);
    t.data.copy(out, dataOffset);
    dataOffset += (t.origLen + 3) & ~3;
  });
  return out;
}

function ensurePinnedFonts(repoRoot = REPO_ROOT) {
  fs.mkdirSync(FONT_CACHE_DIR, { recursive: true });
  for (const fam of ["sans", "mono"]) {
    for (const [weight, style] of FONT_VARIANTS) {
      const dst = path.join(FONT_CACHE_DIR, `ibm-plex-${fam}-${weight}-${style}.ttf`);
      if (fs.existsSync(dst)) continue;
      const src = path.join(
        repoRoot,
        "node_modules",
        `@fontsource/ibm-plex-${fam}`,
        "files",
        `ibm-plex-${fam}-latin-${weight}-${style}.woff`,
      );
      fs.writeFileSync(dst, woffToTtf(fs.readFileSync(src)));
    }
  }
  return FONT_CACHE_DIR;
}

export function compileTypst(inputPath, outputPath, repoRoot = REPO_ROOT) {
  const fontDir = ensurePinnedFonts(repoRoot);
  const absInput = path.resolve(repoRoot, inputPath);
  const relInput = path.relative(repoRoot, absInput);
  const args = [
    "compile",
    "--root",
    repoRoot,
    "--ignore-system-fonts",
    "--ignore-embedded-fonts",
    "--font-path",
    fontDir,
    "--diagnostic-format",
    "short",
  ];

  if (relInput === path.join("scripts", "og-card.typ")) {
    const sampleCards = JSON.stringify([
      {
        eyebrow: "DRY RUN",
        badge: "CHECK",
        title: "OG Card Compile Check",
        titleSize: 32,
        description: "Synthetic card payload for Typst compile verification.",
        footerLeft: "portfolio",
        footerRight: "check",
        accent: {
          hue: 40,
          lLight: 0.62,
          cLight: 0.17,
          textLLight: 0.45,
          textCLight: 0.15,
        },
      },
    ]);
    args.push("--input", `cards=${sampleCards}`);
  }

  args.push(absInput, outputPath);
  execFileSync("typst", args, {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const inputArg = process.argv[2] ?? "cv/omar-hamdan-cv.typ";
  const outputArg = process.argv[3] ?? path.join(os.tmpdir(), "cv-check.pdf");
  try {
    compileTypst(inputArg, outputArg);
  } catch (err) {
    const stderr = err && typeof err === "object" && "stderr" in err ? String(err.stderr) : "";
    const msg = stderr.trim() || (err instanceof Error ? err.message : String(err));
    process.stderr.write(`${msg}\n`);
    process.exit(1);
  }
}

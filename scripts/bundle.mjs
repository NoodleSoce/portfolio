import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

const DEFAULT_OUT = "portfolio-context.txt";
const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  ".astro",
  ".git",
  ".wrangler",
  "assets-raw",
  "target",
]);
const SKIP_FILES = new Set([
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "portfolio-context.txt",
  "portfolio-diff.txt",
]);
const BINARY_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".avif",
  ".gif",
  ".ico",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".pdf",
  ".wasm",
  ".zip",
  ".gz",
]);

const isSkippedFile = (name) =>
  SKIP_FILES.has(name) ||
  name.endsWith(".lock") ||
  /^portfolio-context.*\.txt$/i.test(name) ||
  /^portfolio-diff.*\.txt$/i.test(name);

const escapeAttr = (value) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
const fmtInt = (value) => value.toLocaleString("en-US");
const fmtKb = (bytes) => `${(bytes / 1024).toFixed(2)} KB`;

function parseCliArgs(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      out: { type: "string" },
      stdout: { type: "boolean", default: false },
    },
    allowPositionals: true,
  });

  const nonEmptyPositionals = positionals.filter((arg) => arg.length > 0);
  const scopeArg = nonEmptyPositionals[0] ?? ".";
  return {
    scopeArg,
    outArg: values.out ?? DEFAULT_OUT,
    useStdout: values.stdout,
  };
}

function collect(entry, excludedPath, files = []) {
  const stats = statSync(entry);
  if (stats.isDirectory()) {
    const entries = readdirSync(entry, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const item of entries) {
      if (item.isDirectory() && SKIP_DIRS.has(item.name)) continue;
      if (!item.isDirectory() && isSkippedFile(item.name)) continue;
      collect(resolve(entry, item.name), excludedPath, files);
    }
    return files;
  }

  if (excludedPath && entry === excludedPath) return files;
  if (isSkippedFile(basename(entry))) return files;
  if (BINARY_EXTS.has(extname(entry).toLowerCase())) return files;

  const buf = readFileSync(entry);
  if (buf.includes(0)) return files;
  files.push(entry);
  return files;
}

function buildBundle(root, files) {
  const entries = files.map((file) => {
    const rel = relative(root, file).replace(/\\/g, "/");
    const text = readFileSync(file, "utf8").trimEnd();
    const xml = `<file path="${escapeAttr(rel)}">\n${text}\n</file>\n`;
    const bytes = Buffer.byteLength(xml, "utf8");
    const tokens = Math.ceil(xml.length / 4);
    const lines = xml.split("\n").length - 1;
    return { rel, xml, bytes, tokens, lines };
  });

  const bundleXml = entries.map((entry) => entry.xml).join("");
  const totalBytes = Buffer.byteLength(bundleXml, "utf8");
  const totalTokens = Math.ceil(bundleXml.length / 4);
  const totalLines = entries.reduce((sum, entry) => sum + entry.lines, 0);

  return { entries, bundleXml, totalBytes, totalTokens, totalLines };
}

function formatSummary({ outDisplay, scopeDisplay, entries, totalBytes, totalTokens, totalLines }) {
  const lines = [
    `Bundled ${fmtInt(entries.length)} files -> ${outDisplay} (scope: ${scopeDisplay})`,
    `  Lines:  ${fmtInt(totalLines)}`,
    `  Size:   ${fmtInt(totalBytes)} bytes (${fmtKb(totalBytes)})`,
    `  Tokens: ~${fmtInt(totalTokens)} tokens (est.)`,
  ];

  const topFiles = [...entries]
    .sort((a, b) => b.bytes - a.bytes || a.rel.localeCompare(b.rel))
    .slice(0, 5);

  if (topFiles.length > 0) {
    lines.push("", "Top 5 largest files:");
    const pathWidth = Math.max(...topFiles.map((f) => f.rel.length));
    for (const [index, file] of topFiles.entries()) {
      const share = totalBytes > 0 ? ((file.bytes / totalBytes) * 100).toFixed(1) : "0.0";
      const pathCol = file.rel.padEnd(pathWidth);
      const sizeCol = fmtKb(file.bytes).padStart(9);
      const tokenCol = `~${fmtInt(file.tokens)} tokens (est.)`.padStart(20);
      const shareCol = `${share}%`.padStart(6);
      lines.push(`  ${index + 1}. ${pathCol}  ${sizeCol}  ${tokenCol}  ${shareCol}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

const root = process.cwd();
const { scopeArg, outArg, useStdout } = parseCliArgs(process.argv.slice(2));
const target = resolve(root, scopeArg);
const outPath = resolve(root, outArg);
const excludedPath = useStdout ? null : outPath;

const files = collect(target, excludedPath);
const { entries, bundleXml, totalBytes, totalTokens, totalLines } = buildBundle(root, files);

if (useStdout) {
  process.stdout.write(bundleXml);
} else {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, bundleXml, "utf8");
  const relOut = relative(root, outPath).replace(/\\/g, "/");
  const outDisplay = relOut.startsWith("..") ? outPath : relOut || outArg;
  const scopeDisplay = relative(root, target).replace(/\\/g, "/") || ".";
  process.stdout.write(
    formatSummary({
      outDisplay,
      scopeDisplay,
      entries,
      totalBytes,
      totalTokens,
      totalLines,
    }),
  );
}

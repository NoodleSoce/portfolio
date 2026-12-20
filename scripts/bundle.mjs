import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

const DEFAULT_OUT = "portfolio-context.txt";

const SKIP_FILES = new Set([
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lockb",
  "portfolio-context.txt",
  "portfolio-diff.txt",
  "portfolio-sync.txt",
]);

const SECRET_FILES = new Set([
  ".npmrc",
  ".netrc",
  ".pypirc",
  "credentials.json",
  "service-account.json",
  "secrets.json",
  "secrets.yaml",
  "secrets.yml",
]);

const SECRET_EXTS = new Set([".pem", ".key", ".p12", ".pfx", ".jks", ".keystore", ".ppk", ".kdbx"]);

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
  ".tar",
  ".bz2",
  ".xz",
  ".7z",
  ".mp3",
  ".mp4",
  ".webm",
  ".mov",
  ".exe",
  ".dll",
  ".so",
  ".dylib",
]);

const isSecretOrEnvFile = (name) => {
  const lower = name.toLowerCase();
  return (
    lower === ".env" ||
    lower.startsWith(".env.") ||
    lower === ".dev.vars" ||
    lower.startsWith(".dev.vars.") ||
    SECRET_FILES.has(lower) ||
    SECRET_EXTS.has(extname(lower)) ||
    /^id_(rsa|dsa|ecdsa|ed25519)$/.test(lower)
  );
};

const isSkippedFile = (name) =>
  SKIP_FILES.has(name) ||
  isSecretOrEnvFile(name) ||
  name.endsWith(".lock") ||
  /^portfolio-context.*\.txt$/i.test(name) ||
  /^portfolio-diff.*\.txt$/i.test(name) ||
  /^portfolio-sync.*\.txt$/i.test(name);

const escapeAttr = (value) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
const fmtInt = (value) => value.toLocaleString("en-US");
const fmtKb = (bytes) => `${(bytes / 1024).toFixed(2)} KB`;
const splitNul = (text) => text.split("\0").filter((entry) => entry.length > 0);

function fail(message) {
  process.stderr.write(`Error: ${message}\n`);
  process.exit(1);
}

function parseCliArgs(argv) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        out: { type: "string" },
        stdout: { type: "boolean", default: false },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    fail(`Invalid CLI arguments: ${message}`);
  }

  const { values, positionals } = parsed;

  if (values.out?.startsWith("-")) {
    fail(`Refusing '--out' value starting with '-': ${values.out}`);
  }

  const nonEmptyPositionals = positionals.filter((arg) => arg.length > 0);
  for (const arg of nonEmptyPositionals) {
    if (arg.startsWith("-")) {
      fail(`Refusing argument starting with '-': ${arg}`);
    }
  }

  const scopeArgs = nonEmptyPositionals.length > 0 ? nonEmptyPositionals : ["."];
  return {
    scopeArgs,
    outArg: values.out ?? DEFAULT_OUT,
    useStdout: values.stdout,
  };
}

function resolvePathspecs(root, scopeArgs) {
  const pathspecs = [];
  for (const scope of scopeArgs) {
    const abs = resolve(root, scope);
    const rel = relative(root, abs).replace(/\\/g, "/");
    if (rel === ".." || rel.startsWith("../")) {
      fail(`Path must stay within repository root: ${scope}`);
    }
    pathspecs.push(rel || ".");
  }
  return pathspecs;
}

function collectTrackedFiles(root, pathspecs, excludedPath) {
  const raw = execFileSync("git", ["ls-files", "-z", "--", ...pathspecs], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });

  const relFiles = splitNul(raw).sort((a, b) => a.localeCompare(b));
  const files = [];

  for (const relPath of relFiles) {
    const absPath = resolve(root, relPath);
    if (excludedPath && absPath === excludedPath) continue;

    const name = basename(relPath);
    if (isSkippedFile(name)) continue;
    if (BINARY_EXTS.has(extname(name).toLowerCase())) continue;

    let stats;
    try {
      stats = lstatSync(absPath);
    } catch {
      continue;
    }
    if (!stats.isFile()) continue;

    const buf = readFileSync(absPath);
    if (buf.includes(0)) continue;

    files.push({ absPath, relPath, text: buf.toString("utf8").trimEnd() });
  }

  return files;
}

function buildBundle(files) {
  const entries = files.map(({ relPath, text }) => {
    const xml = `<file path="${escapeAttr(relPath)}">\n${text}\n</file>\n`;
    const bytes = Buffer.byteLength(xml, "utf8");
    const tokens = Math.ceil(xml.length / 4);
    const lines = xml.split("\n").length - 1;
    return { rel: relPath, xml, bytes, tokens, lines };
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
const { scopeArgs, outArg, useStdout } = parseCliArgs(process.argv.slice(2));
const pathspecs = resolvePathspecs(root, scopeArgs);
const outPath = resolve(root, outArg);
const excludedPath = useStdout ? null : outPath;

const files = collectTrackedFiles(root, pathspecs, excludedPath);
const { entries, bundleXml, totalBytes, totalTokens, totalLines } = buildBundle(files);

if (useStdout) {
  process.stdout.write(bundleXml);
} else {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, bundleXml, "utf8");
  const relOut = relative(root, outPath).replace(/\\/g, "/");
  const outDisplay = relOut.startsWith("..") ? outPath : relOut || outArg;
  const scopeDisplay = pathspecs.join(", ");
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

import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, extname, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

const LOCKFILE_NAME = "pnpm-lock.yaml";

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

const fmtInt = (value) => value.toLocaleString("en-US");
const fmtKb = (bytes) => `${(bytes / 1024).toFixed(2)} KB`;
const splitNul = (text) => text.split("\0").filter((entry) => entry.length > 0);
const splitLines = (text) =>
  text
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);
const escapeAttr = (value) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

function fail(message) {
  process.stderr.write(`Error: ${message}\n`);
  process.exit(1);
}

function git(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function hasRef(ref, cwd) {
  try {
    execFileSync("git", ["rev-parse", "--verify", "--quiet", ref], {
      cwd,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function readOptional(absPath) {
  try {
    return readFileSync(absPath, "utf8");
  } catch {
    return null;
  }
}

function isSecretOrEnvFile(name) {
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
}

function isGeneratedOutput(relPath, excludedRelPath = null) {
  const name = basename(relPath);
  if (excludedRelPath && relPath === excludedRelPath) return true;
  return (
    /^portfolio-diff.*\.txt$/i.test(name) ||
    /^portfolio-context.*\.txt$/i.test(name) ||
    /^portfolio-sync.*\.txt$/i.test(name)
  );
}

function isSkippedBundleFile(name) {
  return (
    SKIP_FILES.has(name) ||
    isSecretOrEnvFile(name) ||
    name.endsWith(".lock") ||
    isGeneratedOutput(name)
  );
}

function writeReport(root, outArg, content, useStdout) {
  if (useStdout) {
    process.stdout.write(content);
    return null;
  }
  const outPath = resolve(root, outArg);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, content, "utf8");
  const relOut = relative(root, outPath).replace(/\\/g, "/");
  return relOut.startsWith("..") ? outPath : relOut || outArg;
}

// --- sync ---

const compareCodePoints = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function readRequired(absPath, displayPath) {
  const content = readOptional(absPath);
  if (content === null) {
    fail(`Missing required file for 'sync': ${displayPath}`);
  }
  const trimmed = content.trimEnd();
  if (trimmed.length === 0) {
    fail(`Required file for 'sync' is empty: ${displayPath}`);
  }
  return trimmed;
}

function readRuleFiles(root) {
  const rulesDir = resolve(root, ".agents/rules");
  let entries;
  try {
    entries = readdirSync(rulesDir);
  } catch {
    fail("Missing required directory for 'sync': .agents/rules");
  }
  const names = entries.filter((entry) => entry.endsWith(".md")).sort(compareCodePoints);
  if (names.length === 0) {
    fail("No rule markdown files found in .agents/rules");
  }
  return names.map((name) => {
    const relPath = `.agents/rules/${name}`;
    return {
      relPath,
      content: readRequired(resolve(rulesDir, name), relPath),
    };
  });
}

function extractJustRecipes(justfileText) {
  const recipes = [];
  let pendingComments = [];
  let isPrivate = false;

  for (const rawLine of justfileText.split(/\r?\n/)) {
    const line = rawLine.trimEnd();

    if (line.length === 0 || /^[ \t]/.test(line)) {
      pendingComments = [];
      isPrivate = false;
      continue;
    }

    if (line.startsWith("#")) {
      const comment = line.replace(/^#+\s?/, "").trim();
      if (comment.length > 0) pendingComments.push(comment);
      continue;
    }

    if (line.startsWith("[") && line.endsWith("]")) {
      if (/\bprivate\b/.test(line)) isPrivate = true;
      continue;
    }

    if (/^(?:set|export|alias|mod|import)\b/.test(line)) {
      pendingComments = [];
      isPrivate = false;
      continue;
    }

    const match = line.match(/^([a-zA-Z0-9_-]+)(?:\s+([^:=]+?))?:(?!=)/);
    if (match?.[1]) {
      const name = match[1];
      const params = match[2]?.trim() ?? "";
      const signature = params.length > 0 ? `${name} ${params}` : name;
      if (!isPrivate && !name.startsWith("_")) {
        recipes.push({
          signature,
          description: pendingComments.join(" "),
        });
      }
      pendingComments = [];
      isPrivate = false;
      continue;
    }

    pendingComments = [];
    isPrivate = false;
  }

  return recipes;
}

function extractQuotedStrings(block) {
  const cleaned = block
    .split(/\r?\n/)
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n");
  const items = [];
  for (const match of cleaned.matchAll(/["']([^"']+)["']/g)) {
    if (match[1]) items.push(match[1]);
  }
  return items;
}

function collectPlaywrightFiles(root) {
  const specs = [];
  const helpers = [];
  const legacySpec = resolve(root, "tests/ui.spec.ts");
  if (existsSync(legacySpec)) {
    specs.push({ relPath: "tests/ui.spec.ts", absPath: legacySpec });
  }
  const e2eDir = resolve(root, "tests/e2e");
  if (existsSync(e2eDir)) {
    const names = readdirSync(e2eDir)
      .filter((entry) => entry.endsWith(".ts"))
      .sort(compareCodePoints);
    for (const name of names) {
      const entry = { relPath: `tests/e2e/${name}`, absPath: resolve(e2eDir, name) };
      if (name.endsWith(".spec.ts")) {
        specs.push(entry);
      } else {
        helpers.push(entry);
      }
    }
  }
  return { specs, helpers };
}

function extractPlaywrightInventory(root) {
  const { specs, helpers } = collectPlaywrightFiles(root);
  if (specs.length === 0) {
    fail("No Playwright spec files found (expected tests/ui.spec.ts or tests/e2e/*.spec.ts).");
  }

  const routeSet = new Set();
  const disabledSet = new Set();

  for (const file of [...helpers, ...specs]) {
    const text = readOptional(file.absPath) ?? "";
    for (const match of text.matchAll(
      /(?:export\s+)?const\s+ROUTES\s*(?::[^=]+)?=\s*\[([\s\S]*?)\]/g,
    )) {
      if (match[1]) {
        for (const route of extractQuotedStrings(match[1])) {
          routeSet.add(route);
        }
      }
    }
    for (const match of text.matchAll(/page\.goto\(\s*["'](\/[^"']*)["']/g)) {
      if (match[1]) routeSet.add(match[1]);
    }
    for (const match of text.matchAll(/\.disableRules\(\[([\s\S]*?)\]\)/g)) {
      if (match[1]) {
        for (const rule of extractQuotedStrings(match[1])) {
          disabledSet.add(rule);
        }
      }
    }
  }

  return {
    sources: specs.map((spec) => spec.relPath),
    routes: [...routeSet],
    disabledRules: [...disabledSet].sort(compareCodePoints),
  };
}

function runSync(root, argv) {
  if (argv.length > 0) {
    fail(`'sync' does not accept extra arguments: ${argv.join(" ")}`);
  }
  const branch = git(["rev-parse", "--abbrev-ref", "HEAD"], root).trimEnd();
  const statusShort = git(["status", "--short"], root).trimEnd();
  const logLines = git(["log", "-n", "10", "--oneline"], root).trimEnd();
  const statusMd = readRequired(resolve(root, "docs/STATUS.md"), "docs/STATUS.md");
  const agentsMd = readRequired(resolve(root, "AGENTS.md"), "AGENTS.md");
  const rules = readRuleFiles(root);
  const justfileText = readRequired(resolve(root, "Justfile"), "Justfile");
  const recipes = extractJustRecipes(justfileText);
  if (recipes.length === 0) {
    fail("No public recipes parsed from Justfile.");
  }
  const { sources, routes, disabledRules } = extractPlaywrightInventory(root);
  if (routes.length === 0) {
    fail(`No Playwright routes parsed from: ${sources.join(", ")}`);
  }

  const ruleSections = rules.flatMap((rule, index) => [
    ...(index > 0 ? [""] : []),
    `### ${rule.relPath}`,
    "",
    rule.content,
  ]);
  const recipeLines = recipes.map((recipe) =>
    recipe.description.length > 0
      ? `- \`${recipe.signature}\` — ${recipe.description}`
      : `- \`${recipe.signature}\` — (no description)`,
  );

  const report = [
    "## 1. Git Snapshot",
    `Branch: ${branch}`,
    "Status:",
    statusShort || "(clean)",
    "Recent commits (last 10):",
    logLines,
    "",
    "## 2. docs/STATUS.md",
    statusMd,
    "",
    "## 3. AGENTS.md",
    agentsMd,
    "",
    "## 4. .agents/rules",
    ...ruleSections,
    "",
    "## 5. Justfile Recipe Inventory",
    ...recipeLines,
    "",
    "## 6. Playwright Route Inventory",
    `Spec files: ${sources.join(", ")}`,
    `Routes (${routes.length}): ${routes.join(", ")}`,
    `Disabled axe rules: ${disabledRules.length > 0 ? disabledRules.join(", ") : "(none)"}`,
    "",
  ].join("\n");

  const outDisplay = writeReport(root, "portfolio-sync.txt", report, false);
  const totalBytes = Buffer.byteLength(report, "utf8");
  process.stdout.write(
    `${[
      `Synced context -> ${outDisplay}`,
      `  Lines:  ${fmtInt(report.split("\n").length - 1)}`,
      `  Size:   ${fmtInt(totalBytes)} bytes (${fmtKb(totalBytes)})`,
      `  Tokens: ~${fmtInt(Math.ceil(report.length / 4))} tokens (est.)`,
    ].join("\n")}\n`,
  );
}

// --- diff ---

function readUntrackedTextFiles(root, untrackedFiles, includeLockfile) {
  const included = [];
  const skippedBinary = [];
  const skippedSecret = [];

  for (const relPath of untrackedFiles) {
    const name = basename(relPath);
    if (!includeLockfile && name === LOCKFILE_NAME) continue;
    if (isSecretOrEnvFile(name)) {
      skippedSecret.push(relPath);
      continue;
    }
    const absPath = resolve(root, relPath);
    let stats;
    try {
      stats = lstatSync(absPath);
    } catch {
      continue;
    }
    if (!stats.isFile()) continue;
    const buf = readFileSync(absPath);
    if (buf.includes(0)) {
      skippedBinary.push(relPath);
      continue;
    }
    included.push({ relPath, content: buf.toString("utf8").trimEnd() });
  }
  return { included, skippedBinary, skippedSecret };
}

function runDiff(root, argv) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        out: { type: "string" },
        stdout: { type: "boolean", default: false },
        "include-lockfile": { type: "boolean", default: false },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch (error) {
    fail(`Invalid CLI arguments: ${error instanceof Error ? error.message : String(error)}`);
  }

  const { values, positionals } = parsed;
  if (values.out?.startsWith("-")) {
    fail(`Refusing '--out' value starting with '-': ${values.out}`);
  }
  const nonEmpty = positionals.filter((arg) => arg.length > 0);
  for (const arg of nonEmpty) {
    if (arg.startsWith("-")) fail(`Refusing argument starting with '-': ${arg}`);
  }
  if (nonEmpty.length > 1) {
    fail(`Expected at most one range argument, received ${nonEmpty.length}.`);
  }

  const rangeArg = nonEmpty[0] ?? null;
  const outArg = values.out ?? "portfolio-diff.txt";
  const useStdout = values.stdout;
  const includeLockfile = values["include-lockfile"];
  const relOutRaw = relative(root, resolve(root, outArg)).replace(/\\/g, "/");
  const excludedRelPath = useStdout || relOutRaw.startsWith("..") ? null : relOutRaw;

  const hasHead = hasRef("HEAD", root);
  const branch = hasHead
    ? git(["rev-parse", "--abbrev-ref", "HEAD"], root).trim()
    : "HEAD (unborn)";
  const statusShort = git(["status", "--short"], root).trimEnd();
  const untrackedFiles = splitNul(
    git(["ls-files", "--others", "--exclude-standard", "-z", "--", "."], root),
  )
    .filter((relPath) => !isGeneratedOutput(relPath, excludedRelPath))
    .sort((a, b) => a.localeCompare(b));

  const pathspecArgs = includeLockfile ? ["--", "."] : ["--", ".", `:!${LOCKFILE_NAME}`];
  let modeLabel = "";
  let statOutput = "";
  let changedFilesCount = 0;
  let patchOutput = "";

  if (rangeArg) {
    modeLabel = rangeArg;
    statOutput = git(["diff", "--stat", rangeArg, "--", "."], root).trimEnd();
    changedFilesCount = splitLines(git(["diff", "--name-only", rangeArg, "--", "."], root)).length;
    patchOutput = git(["diff", rangeArg, ...pathspecArgs], root).trimEnd();
  } else {
    const trackedDirty =
      git(["status", "--porcelain", "--untracked-files=no"], root).trim().length > 0;
    if (trackedDirty && hasHead) {
      modeLabel = "working-tree vs HEAD";
      statOutput = git(["diff", "--stat", "HEAD", "--", "."], root).trimEnd();
      const trackedNames = splitLines(git(["diff", "--name-only", "HEAD", "--", "."], root));
      changedFilesCount = new Set([...trackedNames, ...untrackedFiles]).size;
      patchOutput = git(["diff", "HEAD", ...pathspecArgs], root).trimEnd();
    } else if (untrackedFiles.length > 0) {
      modeLabel = "working-tree (untracked only)";
      changedFilesCount = untrackedFiles.length;
    } else if (hasRef("HEAD~1", root)) {
      modeLabel = "HEAD~1..HEAD";
      statOutput = git(["diff", "--stat", "HEAD~1..HEAD", "--", "."], root).trimEnd();
      changedFilesCount = splitLines(
        git(["diff", "--name-only", "HEAD~1..HEAD", "--", "."], root),
      ).length;
      patchOutput = git(["diff", "HEAD~1..HEAD", ...pathspecArgs], root).trimEnd();
    } else if (hasHead) {
      modeLabel = "HEAD (initial commit)";
      statOutput = git(["show", "--stat", "--format=", "HEAD", "--", "."], root).trimEnd();
      changedFilesCount = splitLines(
        git(["show", "--name-only", "--format=", "HEAD", "--", "."], root),
      ).length;
      patchOutput = git(["show", "HEAD", ...pathspecArgs], root).trimEnd();
    } else {
      modeLabel = "empty repository";
    }
  }

  const sections = [
    `Branch: ${branch}`,
    `Mode: ${modeLabel}`,
    `Lockfile hunks: ${includeLockfile ? "included" : "excluded (pnpm-lock.yaml shown in status/stat only)"}`,
    "",
    "## git status --short",
    statusShort || "(clean)",
    "",
    "## git diff --stat",
    statOutput || "(none)",
  ];

  if (untrackedFiles.length > 0) {
    sections.push("", "## Untracked files", ...untrackedFiles);
  }
  sections.push("", "## Diff", patchOutput || "(none)");

  if (untrackedFiles.length > 0) {
    const { included, skippedBinary, skippedSecret } = readUntrackedTextFiles(
      root,
      untrackedFiles,
      includeLockfile,
    );
    if (included.length > 0 || skippedBinary.length > 0 || skippedSecret.length > 0) {
      sections.push("", "## Untracked file contents");
      for (const file of included) {
        sections.push("", `=== Untracked file: ${file.relPath} ===`, file.content);
      }
      for (const relPath of skippedBinary) {
        sections.push("", `=== Untracked file: ${relPath} (binary skipped) ===`);
      }
      for (const relPath of skippedSecret) {
        sections.push("", `=== Untracked file: ${relPath} (secret/env file skipped) ===`);
      }
    }
  }

  sections.push("");
  const report = sections.join("\n");
  const outDisplay = writeReport(root, outArg, report, useStdout);
  if (outDisplay !== null) {
    const totalBytes = Buffer.byteLength(report, "utf8");
    process.stdout.write(
      `${[
        `Diffed ${fmtInt(changedFilesCount)} file(s) -> ${outDisplay} (mode: ${modeLabel})`,
        `  Lines:  ${fmtInt(report.length === 0 ? 0 : report.split("\n").length - 1)}`,
        `  Size:   ${fmtInt(totalBytes)} bytes (${fmtKb(totalBytes)})`,
        `  Tokens: ~${fmtInt(Math.ceil(report.length / 4))} tokens (est.)`,
      ].join("\n")}\n`,
    );
  }
}

// --- bundle ---

function runBundle(root, argv) {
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
    fail(`Invalid CLI arguments: ${error instanceof Error ? error.message : String(error)}`);
  }

  const { values, positionals } = parsed;
  if (values.out?.startsWith("-")) {
    fail(`Refusing '--out' value starting with '-': ${values.out}`);
  }
  const nonEmpty = positionals.filter((arg) => arg.length > 0);
  for (const arg of nonEmpty) {
    if (arg.startsWith("-")) fail(`Refusing argument starting with '-': ${arg}`);
  }

  const scopeArgs = nonEmpty.length > 0 ? nonEmpty : ["."];
  const pathspecs = scopeArgs.map((scope) => {
    const rel = relative(root, resolve(root, scope)).replace(/\\/g, "/");
    if (rel === ".." || rel.startsWith("../")) {
      fail(`Path must stay within repository root: ${scope}`);
    }
    return rel || ".";
  });

  const outArg = values.out ?? "portfolio-context.txt";
  const useStdout = values.stdout;
  const excludedPath = useStdout ? null : resolve(root, outArg);

  const relFiles = splitNul(git(["ls-files", "-z", "--", ...pathspecs], root)).sort((a, b) =>
    a.localeCompare(b),
  );
  const entries = [];
  for (const relPath of relFiles) {
    const absPath = resolve(root, relPath);
    if (excludedPath && absPath === excludedPath) continue;
    const name = basename(relPath);
    if (isSkippedBundleFile(name)) continue;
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

    const xml = `<file path="${escapeAttr(relPath)}">\n${buf.toString("utf8").trimEnd()}\n</file>\n`;
    entries.push({
      rel: relPath,
      xml,
      bytes: Buffer.byteLength(xml, "utf8"),
      tokens: Math.ceil(xml.length / 4),
      lines: xml.split("\n").length - 1,
    });
  }

  const bundleXml = entries.map((entry) => entry.xml).join("");
  const outDisplay = writeReport(root, outArg, bundleXml, useStdout);
  if (outDisplay !== null) {
    const totalBytes = Buffer.byteLength(bundleXml, "utf8");
    const totalLines = entries.reduce((sum, entry) => sum + entry.lines, 0);
    const lines = [
      `Bundled ${fmtInt(entries.length)} files -> ${outDisplay} (scope: ${pathspecs.join(", ")})`,
      `  Lines:  ${fmtInt(totalLines)}`,
      `  Size:   ${fmtInt(totalBytes)} bytes (${fmtKb(totalBytes)})`,
      `  Tokens: ~${fmtInt(Math.ceil(bundleXml.length / 4))} tokens (est.)`,
    ];

    const topFiles = [...entries]
      .sort((a, b) => b.bytes - a.bytes || a.rel.localeCompare(b.rel))
      .slice(0, 5);
    if (topFiles.length > 0) {
      lines.push("", "Top 5 largest files:");
      const pathWidth = Math.max(...topFiles.map((file) => file.rel.length));
      for (const [index, file] of topFiles.entries()) {
        const share = totalBytes > 0 ? ((file.bytes / totalBytes) * 100).toFixed(1) : "0.0";
        lines.push(
          `  ${index + 1}. ${file.rel.padEnd(pathWidth)}  ${fmtKb(file.bytes).padStart(9)}  ${`~${fmtInt(file.tokens)} tokens (est.)`.padStart(20)}  ${`${share}%`.padStart(6)}`,
        );
      }
    }
    process.stdout.write(`${lines.join("\n")}\n`);
  }
}

// --- dispatch ---

const [command, ...rest] = process.argv.slice(2);
const root = process.cwd();

switch (command) {
  case "sync":
    runSync(root, rest);
    break;
  case "diff":
    runDiff(root, rest);
    break;
  case "bundle":
    runBundle(root, rest);
    break;
  default:
    fail("Usage: node scripts/context.mjs <sync|diff|bundle> [args...]");
}

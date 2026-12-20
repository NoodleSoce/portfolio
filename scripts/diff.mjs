import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

const DEFAULT_OUT = "portfolio-diff.txt";
const LOCKFILE_NAME = "pnpm-lock.yaml";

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

const fmtInt = (value) => value.toLocaleString("en-US");
const fmtKb = (bytes) => `${(bytes / 1024).toFixed(2)} KB`;
const splitLines = (text) =>
  text
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);
const splitNul = (text) => text.split("\0").filter((entry) => entry.length > 0);

const isGeneratedOutput = (relPath, excludedRelPath) => {
  const name = basename(relPath);
  if (excludedRelPath && relPath === excludedRelPath) return true;
  return (
    name === "portfolio-diff.txt" ||
    name === "portfolio-context.txt" ||
    name === "portfolio-sync.txt" ||
    /^portfolio-diff.*\.txt$/i.test(name) ||
    /^portfolio-context.*\.txt$/i.test(name) ||
    /^portfolio-sync.*\.txt$/i.test(name)
  );
};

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

function parseCliArgs(argv) {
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

  if (nonEmptyPositionals.length > 1) {
    fail(`Expected at most one range argument, received ${nonEmptyPositionals.length}.`);
  }

  return {
    rangeArg: nonEmptyPositionals[0] ?? null,
    outArg: values.out ?? DEFAULT_OUT,
    useStdout: values.stdout,
    includeLockfile: values["include-lockfile"],
  };
}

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

    included.push({
      relPath,
      content: buf.toString("utf8").trimEnd(),
    });
  }

  return { included, skippedBinary, skippedSecret };
}

function collectDiff(root, { rangeArg, includeLockfile, excludedRelPath }) {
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
  const totalBytes = Buffer.byteLength(report, "utf8");
  const totalTokens = Math.ceil(report.length / 4);
  const totalLines = report.length === 0 ? 0 : report.split("\n").length - 1;

  return {
    report,
    modeLabel,
    changedFilesCount,
    totalBytes,
    totalTokens,
    totalLines,
  };
}

function formatSummary({
  outDisplay,
  modeLabel,
  changedFilesCount,
  totalLines,
  totalBytes,
  totalTokens,
}) {
  return `${[
    `Diffed ${fmtInt(changedFilesCount)} file(s) -> ${outDisplay} (mode: ${modeLabel})`,
    `  Lines:  ${fmtInt(totalLines)}`,
    `  Size:   ${fmtInt(totalBytes)} bytes (${fmtKb(totalBytes)})`,
    `  Tokens: ~${fmtInt(totalTokens)} tokens (est.)`,
  ].join("\n")}\n`;
}

const root = process.cwd();
const { rangeArg, outArg, useStdout, includeLockfile } = parseCliArgs(process.argv.slice(2));
const outPath = resolve(root, outArg);
const relOutRaw = relative(root, outPath).replace(/\\/g, "/");
const excludedRelPath = useStdout || relOutRaw.startsWith("..") ? null : relOutRaw;

const result = collectDiff(root, { rangeArg, includeLockfile, excludedRelPath });

if (useStdout) {
  process.stdout.write(result.report);
} else {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, result.report, "utf8");
  const outDisplay = relOutRaw.startsWith("..") ? outPath : relOutRaw || outArg;
  process.stdout.write(
    formatSummary({
      outDisplay,
      modeLabel: result.modeLabel,
      changedFilesCount: result.changedFilesCount,
      totalLines: result.totalLines,
      totalBytes: result.totalBytes,
      totalTokens: result.totalTokens,
    }),
  );
}

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

const DEFAULT_OUT = "portfolio-diff.txt";
const LOCKFILE_PATHSPEC = ["--", ".", ":!pnpm-lock.yaml"];

const fmtInt = (value) => value.toLocaleString("en-US");
const fmtKb = (bytes) => `${(bytes / 1024).toFixed(2)} KB`;
const splitLines = (text) =>
  text
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);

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
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      out: { type: "string" },
      stdout: { type: "boolean", default: false },
      "include-lockfile": { type: "boolean", default: false },
    },
    allowPositionals: true,
  });

  const nonEmptyPositionals = positionals.filter((arg) => arg.length > 0);
  return {
    rangeArg: nonEmptyPositionals[0] ?? null,
    outArg: values.out ?? DEFAULT_OUT,
    useStdout: values.stdout,
    includeLockfile: values["include-lockfile"],
  };
}

function collectDiff(root, { rangeArg, includeLockfile }) {
  const hasHead = hasRef("HEAD", root);
  const branch = hasHead
    ? git(["rev-parse", "--abbrev-ref", "HEAD"], root).trim()
    : "HEAD (unborn)";
  const statusShort = git(["status", "--short"], root).trimEnd();
  const untrackedFiles = splitLines(git(["ls-files", "--others", "--exclude-standard"], root));
  const lockfileArgs = includeLockfile ? [] : LOCKFILE_PATHSPEC;

  let modeLabel = "";
  let statOutput = "";
  let changedFilesCount = 0;
  let patchOutput = "";

  if (rangeArg) {
    modeLabel = rangeArg;
    statOutput = git(["diff", "--stat", rangeArg], root).trimEnd();
    changedFilesCount = splitLines(git(["diff", "--name-only", rangeArg], root)).length;
    patchOutput = git(["diff", rangeArg, ...lockfileArgs], root).trimEnd();
  } else {
    const trackedDirty =
      git(["status", "--porcelain", "--untracked-files=no"], root).trim().length > 0;

    if (trackedDirty && hasHead) {
      modeLabel = "working-tree vs HEAD";
      statOutput = git(["diff", "--stat", "HEAD"], root).trimEnd();
      const trackedNames = splitLines(git(["diff", "--name-only", "HEAD"], root));
      changedFilesCount = new Set([...trackedNames, ...untrackedFiles]).size;
      patchOutput = git(["diff", "HEAD", ...lockfileArgs], root).trimEnd();
    } else if (untrackedFiles.length > 0) {
      modeLabel = "working-tree (untracked only)";
      changedFilesCount = untrackedFiles.length;
    } else if (hasRef("HEAD~1", root)) {
      modeLabel = "HEAD~1..HEAD";
      statOutput = git(["diff", "--stat", "HEAD~1..HEAD"], root).trimEnd();
      changedFilesCount = splitLines(git(["diff", "--name-only", "HEAD~1..HEAD"], root)).length;
      patchOutput = git(["diff", "HEAD~1..HEAD", ...lockfileArgs], root).trimEnd();
    } else if (hasHead) {
      modeLabel = "HEAD (initial commit)";
      statOutput = git(["show", "--stat", "--format=", "HEAD"], root).trimEnd();
      changedFilesCount = splitLines(
        git(["show", "--name-only", "--format=", "HEAD"], root),
      ).length;
      patchOutput = git(["show", "HEAD", ...lockfileArgs], root).trimEnd();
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

  sections.push("", "## Diff", patchOutput || "(none)", "");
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
const result = collectDiff(root, { rangeArg, includeLockfile });

if (useStdout) {
  process.stdout.write(result.report);
} else {
  const outPath = resolve(root, outArg);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, result.report, "utf8");
  const relOut = relative(root, outPath).replace(/\\/g, "/");
  const outDisplay = relOut.startsWith("..") ? outPath : relOut || outArg;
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

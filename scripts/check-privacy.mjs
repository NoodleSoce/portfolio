import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { extname, resolve } from "node:path";

const REPO_ROOT = process.cwd();

const ALLOWED_CV_PATHS = new Set(["cv/omar-hamdan-cv.typ", "public/omar-hamdan-cv.pdf"]);

const SKIP_FILES = new Set(["pnpm-lock.yaml", "Cargo.lock"]);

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
  ".mp4",
  ".webm",
]);

const RULES = [
  {
    id: "email-literal",
    description: "Contact email address outside CV files",
    pattern: /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi,
  },
  {
    id: "mailto-link",
    description: "mailto: URI inside website source or public assets",
    pattern: /\bmailto:/gi,
    pathFilter: (relPath) => relPath.startsWith("src/") || relPath.startsWith("public/"),
  },
  {
    id: "uae-phone",
    description: "UAE phone number (+971 followed by digits)",
    pattern: /\+971[\s-]?\d/g,
  },
  {
    id: "gpa-figure",
    description: "Numeric GPA figure outside CV files",
    pattern: /\b[0-4]\.\d{2}\s*\/\s*4(?:\.00?)?\b|\bGPA\s*[:=]?\s*[0-4]\.\d/gi,
  },
  {
    id: "linkedin-url",
    description: "LinkedIn profile URL",
    pattern: /linkedin\.com\/in\//gi,
  },
];

function getRepoFiles() {
  const raw = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  return [...new Set(raw.split("\0").filter((entry) => entry.length > 0))];
}

const violations = [];
let scannedCount = 0;

for (const relPath of getRepoFiles()) {
  if (ALLOWED_CV_PATHS.has(relPath) || SKIP_FILES.has(relPath)) continue;
  if (BINARY_EXTS.has(extname(relPath).toLowerCase())) continue;

  const absPath = resolve(REPO_ROOT, relPath);
  let stats;
  try {
    stats = lstatSync(absPath);
  } catch {
    continue;
  }
  if (!stats.isFile()) continue;

  const buf = readFileSync(absPath);
  if (buf.includes(0)) continue;

  scannedCount++;
  const lines = buf.toString("utf8").split(/\r?\n/);

  for (const rule of RULES) {
    if (rule.pathFilter && !rule.pathFilter(relPath)) continue;
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index] ?? "";
      rule.pattern.lastIndex = 0;
      if (rule.pattern.test(line)) {
        violations.push(`${relPath}:${index + 1} [${rule.id}] ${rule.description}`);
      }
    }
  }
}

if (violations.length > 0) {
  process.stderr.write(
    `Privacy guard failed (${violations.length} violation(s) outside CV files):\n${violations.map((v) => `  - ${v}`).join("\n")}\n`,
  );
  process.exit(1);
}

process.stdout.write(`Privacy guard clean (${scannedCount} tracked non-CV text files scanned).\n`);

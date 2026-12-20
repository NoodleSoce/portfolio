import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const OUT_FILE = "portfolio-sync.txt";

const fmtInt = (value) => value.toLocaleString("en-US");
const fmtKb = (bytes) => `${(bytes / 1024).toFixed(2)} KB`;

function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trimEnd();
}

function readOptional(absPath) {
  try {
    return readFileSync(absPath, "utf8");
  } catch {
    return null;
  }
}

function extractSummary(markdown) {
  const fmMatch = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fmMatch?.[1]) {
    const descMatch = fmMatch[1].match(/^description:\s*(.+)$/m);
    if (descMatch?.[1]) {
      return descMatch[1].trim().replace(/^(['"])([\s\S]*)\1$/, "$2");
    }
  }
  const headingMatch = markdown.match(/^#+\s+(.+)$/m);
  return headingMatch?.[1]?.trim() ?? "(no description)";
}

function listRulesAndSkills(root) {
  const lines = [];

  const rulesDir = resolve(root, ".agents/rules");
  const ruleEntries = readdirSync(rulesDir)
    .filter((name) => name.endsWith(".md"))
    .sort((a, b) => a.localeCompare(b));
  for (const name of ruleEntries) {
    const rel = `.agents/rules/${name}`;
    const content = readOptional(resolve(rulesDir, name)) ?? "";
    lines.push(`- ${rel}: ${extractSummary(content)}`);
  }

  const skillsDir = resolve(root, ".agents/skills");
  const skillDirs = readdirSync(skillsDir)
    .filter((name) => {
      try {
        return statSync(resolve(skillsDir, name)).isDirectory();
      } catch {
        return false;
      }
    })
    .sort((a, b) => a.localeCompare(b));
  for (const name of skillDirs) {
    const skillPath = resolve(skillsDir, name, "SKILL.md");
    const content = readOptional(skillPath);
    if (content === null) continue;
    lines.push(`- .agents/skills/${name}/SKILL.md: ${extractSummary(content)}`);
  }

  return lines;
}

function extractJustRecipes(justfileText) {
  const recipes = [];
  for (const line of justfileText.split(/\r?\n/)) {
    const match = line.match(/^([a-zA-Z0-9_-]+)(?:\s+[^:=]*)?:(?!=)/);
    if (match?.[1]) {
      recipes.push(match[1]);
    }
  }
  return recipes;
}

function stripLineComments(code) {
  return code
    .split(/\r?\n/)
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n");
}

function extractQuotedStrings(block) {
  const items = [];
  const cleaned = stripLineComments(block);
  for (const match of cleaned.matchAll(/["']([^"']+)["']/g)) {
    if (match[1]) {
      items.push(match[1]);
    }
  }
  return items;
}

function extractUiSpecInfo(uiSpecText) {
  const routesMatch = uiSpecText.match(/const\s+ROUTES\s*=\s*\[([\s\S]*?)\]/);
  const routes = routesMatch?.[1] ? extractQuotedStrings(routesMatch[1]) : [];

  const disableMatch = uiSpecText.match(/\.disableRules\(\[([\s\S]*?)\]\)/);
  const disabledRules = disableMatch?.[1] ? extractQuotedStrings(disableMatch[1]) : [];

  return { routes, disabledRules };
}

const root = process.cwd();
const branch = git(["rev-parse", "--abbrev-ref", "HEAD"], root);
const statusShort = git(["status", "--short"], root);
const logLines = git(["log", "-n", "8", "--oneline"], root);

const agentsMd = (readOptional(resolve(root, "AGENTS.md")) ?? "").trimEnd();
const ruleSkillLines = listRulesAndSkills(root);
const recipes = extractJustRecipes(readOptional(resolve(root, "Justfile")) ?? "");
const { routes, disabledRules } = extractUiSpecInfo(
  readOptional(resolve(root, "tests/ui.spec.ts")) ?? "",
);

const sections = [
  "## Git",
  `Branch: ${branch}`,
  "Status:",
  statusShort || "(clean)",
  "Recent commits:",
  logLines,
  "",
  "## AGENTS.md",
  agentsMd,
  "",
  "## .agents Rules & Skills",
  ...ruleSkillLines,
  "",
  "## Justfile Recipes",
  recipes.join(", "),
  "",
  "## tests/ui.spec.ts",
  `ROUTES: ${routes.join(", ")}`,
  `Disabled axe rules: ${disabledRules.length > 0 ? disabledRules.join(", ") : "(none)"}`,
  "",
];

const report = sections.join("\n");
const outPath = resolve(root, OUT_FILE);
writeFileSync(outPath, report, "utf8");

const totalBytes = Buffer.byteLength(report, "utf8");
const totalTokens = Math.ceil(report.length / 4);
const totalLines = report.split("\n").length - 1;

process.stdout.write(
  `${[
    `Synced context -> ${OUT_FILE}`,
    `  Lines:  ${fmtInt(totalLines)}`,
    `  Size:   ${fmtInt(totalBytes)} bytes (${fmtKb(totalBytes)})`,
    `  Tokens: ~${fmtInt(totalTokens)} tokens (est.)`,
  ].join("\n")}\n`,
);

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { DOMAIN_ACCENT_TOKENS, DOMAIN_LABELS } from "../src/data/domains.ts";
import { LABS } from "../src/data/labs.ts";
import { SITE } from "../src/data/site.ts";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const EXPECTED_WIDTH = 1200;
const EXPECTED_HEIGHT = 630;

const DEFAULT_ACCENT = {
  hue: 40,
  lLight: 0.61,
  cLight: 0.19,
  textLLight: 0.5,
  textCLight: 0.155,
};

const STATUS_LABELS = {
  completed: "COMPLETED",
  "in-progress": "IN PROGRESS",
  archived: "ARCHIVED",
};

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, "..");
const TEMPLATE_PATH = join(SCRIPT_DIR, "og-card.typ");
const PUBLIC_DIR = join(REPO_ROOT, "public");
const OG_SUBDIR = join(PUBLIC_DIR, "og");

function fail(message) {
  process.stderr.write(`Error: ${message}\n`);
  process.exit(1);
}

function parseFrontmatterScalar(raw) {
  const trimmed = raw.trim();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  ) {
    return JSON.parse(trimmed);
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

function parseProjectFrontmatter(filePath) {
  const content = readFileSync(filePath, "utf8");
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    fail(`Missing YAML frontmatter in ${relative(REPO_ROOT, filePath)}`);
  }

  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const colonIndex = trimmed.indexOf(":");
    if (colonIndex === -1) continue;
    const key = trimmed.slice(0, colonIndex).trim();
    const rawValue = trimmed.slice(colonIndex + 1);
    data[key] = parseFrontmatterScalar(rawValue);
  }
  return data;
}

function loadPublishedProjects() {
  const projectsDir = join(REPO_ROOT, "src/content/projects");
  const entries = readdirSync(projectsDir)
    .filter((file) => /\.(md|mdx)$/.test(file))
    .sort()
    .map((file) => {
      const slug = file.replace(/\.(md|mdx)$/, "");
      const data = parseProjectFrontmatter(join(projectsDir, file));
      return { slug, data };
    })
    .filter(({ data }) => !data.draft);

  return entries;
}

function resolveAccent(domain, hueOverride) {
  const token = DOMAIN_ACCENT_TOKENS[domain];
  if (!token) {
    fail(`Unknown project domain "${domain}" while building OG card spec.`);
  }
  return {
    hue: typeof hueOverride === "number" ? hueOverride : token.hue,
    lLight: token.lLight,
    cLight: token.cLight,
    textLLight: token.textLLight,
    textCLight: token.textCLight,
  };
}

function chooseTitleSize(title) {
  if (title.length <= 16) return 36;
  if (title.length <= 24) return 30;
  if (title.length <= 34) return 27;
  return 24.5;
}

function buildCardSpecs() {
  const profileJson = JSON.parse(readFileSync(join(REPO_ROOT, "src/data/profile.json"), "utf8"));
  const profile = profileJson.profile;
  const siteHost = new URL(SITE.portfolioUrl).host;
  const projects = loadPublishedProjects();

  const cards = [
    {
      outPath: join(PUBLIC_DIR, "og-image.png"),
      eyebrow: SITE.handle,
      badge: profile.targetRole.toUpperCase(),
      title: SITE.name,
      titleSize: 36,
      description:
        "Computer Engineering at AUS. Bare-metal STM32 firmware, self-hosted Debian Linux, and interactive browser labs.",
      footerLeft: `${profile.institution.replace(" (AUS)", "")} · ${profile.location}`,
      footerRight: siteHost,
      accent: DEFAULT_ACCENT,
    },
    {
      outPath: join(OG_SUBDIR, "about.png"),
      eyebrow: "PROFILE // ABOUT",
      badge: profile.targetRole.toUpperCase(),
      title: `About ${SITE.name}`,
      titleSize: 30,
      description:
        "Third-year Computer Engineering student at AUS (Expected May 2028). Coursework, technical tools, honors, and one-page CV.",
      footerLeft: `${profile.shortInstitution} Computer Engineering · ${profile.location}`,
      footerRight: `${siteHost}/about`,
      accent: DEFAULT_ACCENT,
    },
    {
      outPath: join(OG_SUBDIR, "projects.png"),
      eyebrow: "INDEX // PROJECTS",
      badge: `${projects.length} DATASHEETS`,
      title: "Engineering Projects",
      titleSize: 30,
      description:
        "Project writeups covering STM32 bare-metal firmware, a 3D-printed autonomous robot car, and a self-hosted Debian server.",
      footerLeft: `${SITE.name} · ${profile.shortInstitution} Computer Engineering`,
      footerRight: `${siteHost}/projects`,
      accent: DEFAULT_ACCENT,
    },
    {
      outPath: join(OG_SUBDIR, "labs.png"),
      eyebrow: "INDEX // INTERACTIVE LABS",
      badge: "CLIENT-SIDE · ZERO BACKEND",
      title: "Interactive Browser Labs",
      titleSize: 30,
      description:
        "Browser labs for the STM32L476RG monitor (Rust-WASM), the 13.14 m robot car hairpin track (240 Hz TS), and the Debian home server architecture.",
      footerLeft: `${SITE.name} · ${profile.shortInstitution} Computer Engineering`,
      footerRight: `${siteHost}/labs`,
      accent: DEFAULT_ACCENT,
    },
  ];

  for (const { slug, data } of projects) {
    const title = String(data.title ?? "");
    const summary = String(data.summary ?? "");
    const domain = String(data.domain ?? "");
    const status = String(data.status ?? "");
    const course = typeof data.course === "string" ? data.course : undefined;
    const stack = Array.isArray(data.stack) ? data.stack.map(String) : [];

    if (!title || !summary || !domain || !status || stack.length === 0) {
      fail(`Incomplete frontmatter for project "${slug}"`);
    }

    const domainLabel = DOMAIN_LABELS[domain];
    const statusLabel = STATUS_LABELS[status];
    if (!domainLabel || !statusLabel) {
      fail(`Unsupported domain/status for project "${slug}": ${domain} / ${status}`);
    }

    cards.push({
      outPath: join(OG_SUBDIR, "projects", `${slug}.png`),
      eyebrow: `DATASHEET // ${domainLabel}`,
      badge: course ? `${course.toUpperCase()} · ${statusLabel}` : statusLabel,
      title,
      titleSize: chooseTitleSize(title),
      description: summary,
      footerLeft: stack.slice(0, 3).join(" · "),
      footerRight: `${siteHost}/projects/${slug}`,
      accent: resolveAccent(domain, data.accentHue),
    });
  }

  for (const lab of LABS) {
    const slug = lab.href.replace(/^\/labs\//, "");
    cards.push({
      outPath: join(OG_SUBDIR, "labs", `${slug}.png`),
      eyebrow: `LAB // ${DOMAIN_LABELS[lab.domain]} · ${lab.runtime}`,
      badge: `${lab.course.toUpperCase()} · LIVE BENCH`,
      title: lab.selectorTitle,
      titleSize: chooseTitleSize(lab.selectorTitle),
      description: lab.pillSummary,
      footerLeft: lab.stack.slice(0, 3).join(" · "),
      footerRight: `${siteHost}${lab.href}`,
      accent: resolveAccent(lab.domain),
    });
  }

  return cards;
}

function verifyPngBuffer(buffer, label) {
  if (buffer.length < 24 || !buffer.subarray(0, 8).equals(PNG_MAGIC)) {
    fail(`Rendered ${label} does not have valid PNG magic bytes.`);
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width !== EXPECTED_WIDTH || height !== EXPECTED_HEIGHT) {
    fail(
      `Rendered ${label} has dimensions ${width}x${height} (expected ${EXPECTED_WIDTH}x${EXPECTED_HEIGHT}).`,
    );
  }
}

function listPngFiles(dir) {
  if (!existsSync(dir)) return [];
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listPngFiles(abs));
    } else if (entry.isFile() && entry.name.endsWith(".png")) {
      results.push(abs);
    }
  }
  return results.sort();
}

function main() {
  const { values } = parseArgs({
    options: {
      "font-dir": { type: "string" },
      check: { type: "boolean", default: false },
    },
    strict: true,
  });

  const fontDir = values["font-dir"];
  if (!fontDir) {
    fail("Missing required --font-dir argument. Run via 'just og' or 'just check-og'.");
  }

  const cards = buildCardSpecs();
  const payload = cards.map(({ outPath: _outPath, ...card }) => card);

  const workDir = mkdtempSync(join(tmpdir(), "portfolio-og-"));
  try {
    const outputPattern = join(workDir, "card-{p}.png");
    execFileSync(
      "typst",
      [
        "compile",
        "--format",
        "png",
        "--ppi",
        "144",
        "--root",
        REPO_ROOT,
        "--ignore-system-fonts",
        "--ignore-embedded-fonts",
        "--font-path",
        fontDir,
        "--input",
        `cards=${JSON.stringify(payload)}`,
        TEMPLATE_PATH,
        outputPattern,
      ],
      { stdio: "inherit" },
    );

    const expectedSubdirFiles = new Set(
      cards.map((card) => card.outPath).filter((p) => p.startsWith(`${OG_SUBDIR}/`)),
    );

    const mismatches = [];
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const renderedPath = join(workDir, `card-${i + 1}.png`);
      if (!existsSync(renderedPath)) {
        fail(
          `Typst did not produce expected page ${i + 1} (${relative(REPO_ROOT, card.outPath)}).`,
        );
      }
      const renderedBytes = readFileSync(renderedPath);
      const relOut = relative(REPO_ROOT, card.outPath);
      verifyPngBuffer(renderedBytes, relOut);

      if (values.check) {
        if (!existsSync(card.outPath)) {
          mismatches.push(`missing ${relOut}`);
        } else {
          const existingBytes = readFileSync(card.outPath);
          if (!existingBytes.equals(renderedBytes)) {
            mismatches.push(`stale ${relOut}`);
          }
        }
      } else {
        mkdirSync(dirname(card.outPath), { recursive: true });
        writeFileSync(card.outPath, renderedBytes);
      }
    }

    const existingSubdirFiles = listPngFiles(OG_SUBDIR);
    for (const file of existingSubdirFiles) {
      if (!expectedSubdirFiles.has(file)) {
        const relFile = relative(REPO_ROOT, file);
        if (values.check) {
          mismatches.push(`unexpected ${relFile}`);
        } else {
          rmSync(file);
        }
      }
    }

    if (values.check) {
      if (mismatches.length > 0) {
        fail(
          `OG cards are out of sync (${mismatches.join(", ")}). Run 'just og' to regenerate them.`,
        );
      }
      process.stdout.write(`OG cards up to date (${cards.length} PNGs, 1200x630).\n`);
    } else {
      process.stdout.write(`Generated ${cards.length} deterministic OG cards (1200x630).\n`);
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

main();

import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, relative, resolve } from "node:path";

const SKIP_DIRS = new Set(["node_modules", "dist", ".astro", ".git", ".wrangler", "assets-raw"]);
const SKIP_FILES = new Set(["pnpm-lock.yaml", "package-lock.json", "yarn.lock"]);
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

const root = process.cwd();
const target = resolve(root, process.argv[2] || ".");

function collect(entry, files = []) {
  const stats = statSync(entry);
  if (stats.isDirectory()) {
    const entries = readdirSync(entry, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const item of entries) {
      if (item.isDirectory() && SKIP_DIRS.has(item.name)) continue;
      if (!item.isDirectory() && (SKIP_FILES.has(item.name) || item.name.endsWith(".lock")))
        continue;
      collect(resolve(entry, item.name), files);
    }
    return files;
  }
  if (BINARY_EXTS.has(extname(entry).toLowerCase())) return files;
  const buf = readFileSync(entry);
  if (buf.includes(0)) return files;
  files.push(entry);
  return files;
}

const escapeAttr = (value) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
for (const file of collect(target)) {
  const rel = relative(root, file).replace(/\\/g, "/");
  const text = readFileSync(file, "utf8").trimEnd();
  process.stdout.write(`<file path="${escapeAttr(rel)}">\n${text}\n</file>\n`);
}

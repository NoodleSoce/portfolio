set shell := ["bash", "-cu"]

export ASTRO_TELEMETRY_DISABLED := "1"

# Fixed Unix timestamp (2026-12-23T00:00:00Z) for deterministic CV PDF output
cv_creation_timestamp := "1797984000"

default:
    @just --list

# Start local Astro dev server
dev:
    pnpm astro dev

# Fast mid-slice check (Biome + Astro typecheck); reserve `just verify` for closeout
verify-fast:
    pnpm biome check && pnpm astro check

# Strictly read-only verification gate (never modifies tracked files)
verify:
    pnpm biome ci .
    pnpm astro check
    node --test tests/unit/*.test.ts
    for manifest in crates/*/Cargo.toml; do cargo test --locked --manifest-path "$manifest"; done
    cargo build --locked --manifest-path crates/stm32-env-sim/Cargo.toml --target wasm32-unknown-unknown --release
    @built_wasm="crates/stm32-env-sim/target/wasm32-unknown-unknown/release/stm32_env_sim.wasm"; \
    committed_wasm="src/assets/wasm/stm32_env_sim.wasm"; \
    if [[ ! -f "$committed_wasm" ]] || ! cmp -s "$built_wasm" "$committed_wasm"; then \
        echo "Error: $committed_wasm is out of sync with crates/stm32-env-sim. Run 'just wasm' to rebuild it." >&2; \
        exit 1; \
    fi
    pnpm knip
    {{just_executable()}} check-privacy
    {{just_executable()}} check-pdf
    {{just_executable()}} check-og
    pnpm astro build

# Apply Biome formatting and safe lint fixes
fix:
    pnpm biome check --write .

# Build production site and run Playwright + axe UI suite against astro preview
test-ui *args:
    pnpm astro build
    pnpm playwright test {{args}}

# Capture Light + Dark Playwright screenshots of built dist/ routes into .tmp/screenshots/
snap *args:
    @if [[ ! -f dist/index.html ]]; then pnpm astro build; fi
    node scripts/snap.mjs {{args}}

# Run Rust tests, build release WASM, and update the committed .wasm artifact
wasm:
    cargo test --locked --manifest-path crates/stm32-env-sim/Cargo.toml
    cargo build --locked --manifest-path crates/stm32-env-sim/Cargo.toml --target wasm32-unknown-unknown --release
    mkdir -p src/assets/wasm
    cp crates/stm32-env-sim/target/wasm32-unknown-unknown/release/stm32_env_sim.wasm src/assets/wasm/stm32_env_sim.wasm

# Unpack pinned @fontsource WOFF1 files into deterministic static TTFs for Typst
[private]
_extract-cv-fonts dest:
    @if [[ ! -d node_modules/@fontsource/ibm-plex-sans/files ]] || [[ ! -d node_modules/@fontsource/ibm-plex-mono/files ]]; then \
        echo "Error: @fontsource IBM Plex packages not found in node_modules. Run 'pnpm install' first." >&2; \
        exit 1; \
    fi
    @node -e 'const fs = require("node:fs"); const path = require("node:path"); const zlib = require("node:zlib"); const outDir = process.argv[1]; fs.mkdirSync(outDir, { recursive: true }); function woffToTtf(buf) { if (buf.readUInt32BE(0) !== 0x774f4646) throw new Error("Invalid WOFF1 header"); const flavor = buf.readUInt32BE(4); const numTables = buf.readUInt16BE(12); const totalSfntSize = buf.readUInt32BE(16); const tables = []; for (let i = 0; i < numTables; i++) { const o = 44 + i * 20; const tag = buf.readUInt32BE(o); const offset = buf.readUInt32BE(o + 4); const compLen = buf.readUInt32BE(o + 8); const origLen = buf.readUInt32BE(o + 12); const origChecksum = buf.readUInt32BE(o + 16); const raw = buf.subarray(offset, offset + compLen); const data = compLen < origLen ? zlib.inflateSync(raw) : raw; if (data.length !== origLen) throw new Error("WOFF table length mismatch"); tables.push({ tag, origLen, origChecksum, data }); } tables.sort((a, b) => a.tag - b.tag); const out = Buffer.alloc(totalSfntSize); let maxPow2 = 1; let entrySelector = 0; while (maxPow2 * 2 <= numTables) { maxPow2 *= 2; entrySelector++; } const searchRange = maxPow2 * 16; out.writeUInt32BE(flavor, 0); out.writeUInt16BE(numTables, 4); out.writeUInt16BE(searchRange, 6); out.writeUInt16BE(entrySelector, 8); out.writeUInt16BE(numTables * 16 - searchRange, 10); let dataOffset = 12 + numTables * 16; tables.forEach((t, i) => { const rec = 12 + i * 16; out.writeUInt32BE(t.tag, rec); out.writeUInt32BE(t.origChecksum, rec + 4); out.writeUInt32BE(dataOffset, rec + 8); out.writeUInt32BE(t.origLen, rec + 12); t.data.copy(out, dataOffset); dataOffset += (t.origLen + 3) & ~3; }); return out; } const variants = [[400, "normal"], [400, "italic"], [500, "normal"], [600, "normal"], [700, "normal"], [700, "italic"]]; for (const fam of ["sans", "mono"]) { for (const [w, st] of variants) { const src = `node_modules/@fontsource/ibm-plex-${fam}/files/ibm-plex-${fam}-latin-${w}-${st}.woff`; const dst = path.join(outDir, `ibm-plex-${fam}-${w}-${st}.ttf`); fs.writeFileSync(dst, woffToTtf(fs.readFileSync(src))); } }' "{{dest}}"

# Compile CV Typst source deterministically to public PDF
pdf:
    @if [[ ! -f cv/omar-hamdan-cv.typ ]]; then \
        echo "Error: cv/omar-hamdan-cv.typ not found. Create it before running 'just pdf'." >&2; \
        exit 1; \
    fi
    @tmp_dir="$(mktemp -d)"; \
    trap 'rm -rf "$tmp_dir"' EXIT; \
    {{just_executable()}} _extract-cv-fonts "$tmp_dir/fonts"; \
    typst compile \
        --root . \
        --ignore-system-fonts \
        --ignore-embedded-fonts \
        --font-path "$tmp_dir/fonts" \
        --creation-timestamp "{{cv_creation_timestamp}}" \
        cv/omar-hamdan-cv.typ \
        "$tmp_dir/omar-hamdan-cv.pdf"; \
    mkdir -p public; \
    cp "$tmp_dir/omar-hamdan-cv.pdf" public/omar-hamdan-cv.pdf

# Compile CV Typst source to a temp file and verify it matches public/omar-hamdan-cv.pdf (read-only)
check-pdf:
    @if [[ ! -f cv/omar-hamdan-cv.typ ]]; then \
        echo "Error: cv/omar-hamdan-cv.typ not found. Create it before running 'just check-pdf'." >&2; \
        exit 1; \
    fi
    @if [[ ! -f public/omar-hamdan-cv.pdf ]]; then \
        echo "Error: public/omar-hamdan-cv.pdf not found. Run 'just pdf' to rebuild it." >&2; \
        exit 1; \
    fi
    @tmp_dir="$(mktemp -d)"; \
    trap 'rm -rf "$tmp_dir"' EXIT; \
    {{just_executable()}} _extract-cv-fonts "$tmp_dir/fonts"; \
    typst compile \
        --root . \
        --ignore-system-fonts \
        --ignore-embedded-fonts \
        --font-path "$tmp_dir/fonts" \
        --creation-timestamp "{{cv_creation_timestamp}}" \
        cv/omar-hamdan-cv.typ \
        "$tmp_dir/omar-hamdan-cv.pdf"; \
    if ! cmp -s "$tmp_dir/omar-hamdan-cv.pdf" public/omar-hamdan-cv.pdf; then \
        echo "Error: public/omar-hamdan-cv.pdf is out of sync with cv/omar-hamdan-cv.typ. Run 'just pdf' to rebuild it." >&2; \
        exit 1; \
    fi

# Generate deterministic 1200x630 per-route OG PNG cards via Typst + pinned IBM Plex fonts
og:
    @tmp_dir="$(mktemp -d)"; \
    trap 'rm -rf "$tmp_dir"' EXIT; \
    {{just_executable()}} _extract-cv-fonts "$tmp_dir/fonts"; \
    node scripts/og.mjs --font-dir "$tmp_dir/fonts"

# Verify tracked non-CV files contain zero email, mailto, phone, LinkedIn, or GPA figures (read-only)
check-privacy:
    node scripts/check-privacy.mjs

# Verify committed per-route OG PNG cards match deterministic Typst output (read-only)
check-og:
    @tmp_dir="$(mktemp -d)"; \
    trap 'rm -rf "$tmp_dir"' EXIT; \
    {{just_executable()}} _extract-cv-fonts "$tmp_dir/fonts"; \
    node scripts/og.mjs --font-dir "$tmp_dir/fonts" --check

# Build and serve locally via global Wrangler (Cloudflare Workers Static Assets)
preview:
    pnpm astro build
    wrangler dev

# Optional fallback context exporter (web/mobile chat or external audits): just ctx <sync|diff|bundle> [args...]
ctx cmd *args:
    node scripts/context.mjs {{cmd}} {{args}}

# Human-only: push main to origin
push:
    @branch="$(git branch --show-current)"; \
    if [ "$branch" != "main" ]; then \
        echo "Error: 'just push' must run on 'main' (current branch: ${branch:-detached HEAD})." >&2; \
        exit 1; \
    fi
    git push origin main

# Human-only: verify once, build once, test once, push main, and deploy via global Wrangler
ship: verify
    pnpm playwright test
    just push
    wrangler deploy

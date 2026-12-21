set shell := ["bash", "-cu"]

default:
    @just --list

# Start local Astro dev server
dev:
    pnpm astro dev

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
    pnpm astro build
    @for page in dist/index.html dist/projects/debian-home-server/index.html dist/projects/robot-car/index.html; do \
        if grep -qi "katex" "$page"; then \
            echo "Error: unexpected KaTeX asset reference in non-math page $page" >&2; \
            exit 1; \
        fi; \
    done

# Apply Biome formatting and safe lint fixes
fix:
    pnpm biome check --write .

# Build production site and run Playwright + axe UI suite against astro preview
test-ui *args:
    pnpm astro build
    pnpm playwright test {{args}}

# Run Rust tests, build release WASM, and update the committed .wasm artifact
wasm:
    cargo test --locked --manifest-path crates/stm32-env-sim/Cargo.toml
    cargo build --locked --manifest-path crates/stm32-env-sim/Cargo.toml --target wasm32-unknown-unknown --release
    mkdir -p src/assets/wasm
    cp crates/stm32-env-sim/target/wasm32-unknown-unknown/release/stm32_env_sim.wasm src/assets/wasm/stm32_env_sim.wasm

# Compile CV Typst source to public PDF
pdf:
    @if [[ ! -f cv/omar-hamdan-cv.typ ]]; then \
        echo "Error: cv/omar-hamdan-cv.typ not found. Create it before running 'just pdf'." >&2; \
        exit 1; \
    fi
    mkdir -p public
    typst compile cv/omar-hamdan-cv.typ public/omar-hamdan-cv.pdf

# Compile CV Typst source to a temp file to check it builds (read-only)
check-pdf:
    @if [[ ! -f cv/omar-hamdan-cv.typ ]]; then \
        echo "Error: cv/omar-hamdan-cv.typ not found. Create it before running 'just check-pdf'." >&2; \
        exit 1; \
    fi
    @tmp_dir="$(mktemp -d)"; \
    trap 'rm -rf "$tmp_dir"' EXIT; \
    typst compile cv/omar-hamdan-cv.typ "$tmp_dir/omar-hamdan-cv.pdf"

# Build and serve locally via global Wrangler (Cloudflare Workers Static Assets)
preview:
    pnpm astro build
    wrangler dev

# Context exporter for web chat: just ctx <sync|diff|bundle> [args...]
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

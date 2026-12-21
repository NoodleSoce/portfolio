set shell := ["bash", "-cu"]

default:
    @just --list

dev:
    pnpm astro dev

# Run Rust tests, build release WASM, and update the committed .wasm artifact
wasm:
    cargo test --locked --manifest-path crates/stm32-env-sim/Cargo.toml
    cargo build --locked --manifest-path crates/stm32-env-sim/Cargo.toml --target wasm32-unknown-unknown --release
    mkdir -p src/assets/wasm
    cp crates/stm32-env-sim/target/wasm32-unknown-unknown/release/stm32_env_sim.wasm src/assets/wasm/stm32_env_sim.wasm

# Strictly read-only verification gate (never modifies tracked files)
verify:
    pnpm biome ci .
    pnpm astro check
    for manifest in crates/*/Cargo.toml; do cargo test --locked --manifest-path "$manifest"; done
    @tmp_dir="$(mktemp -d)"; \
    trap 'rm -rf "$tmp_dir"' EXIT; \
    cargo build --locked --manifest-path crates/stm32-env-sim/Cargo.toml --target wasm32-unknown-unknown --release --target-dir "$tmp_dir"; \
    built_wasm="$tmp_dir/wasm32-unknown-unknown/release/stm32_env_sim.wasm"; \
    committed_wasm="src/assets/wasm/stm32_env_sim.wasm"; \
    if [[ ! -f "$committed_wasm" ]] || ! cmp -s "$built_wasm" "$committed_wasm"; then \
        echo "Error: $committed_wasm is out of sync with crates/stm32-env-sim. Run 'just wasm' to rebuild it." >&2; \
        exit 1; \
    fi
    pnpm knip
    pnpm astro build

# Apply formatting and safe lint fixes
fix:
    pnpm biome check --write .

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

# Build production site and run Playwright + axe UI suite against astro preview
test-ui *args:
    pnpm astro build
    pnpm playwright test {{args}}

prune:
    pnpm knip

preview:
    pnpm astro build && pnpm wrangler dev

upgrade:
    pnpm outdated

push:
    @branch="$(git branch --show-current)"; \
    if [ "$branch" != "main" ]; then \
        echo "Error: 'just push' must run on 'main' (current branch: ${branch:-detached HEAD})." >&2; \
        exit 1; \
    fi
    git push origin main

deploy: verify
    pnpm wrangler deploy

ship: verify test-ui push deploy

# Write git diff artifact to portfolio-diff.txt and print size/token stats
diff *args:
    node scripts/diff.mjs {{args}}

# Write XML context bundle to portfolio-context.txt and print size/token stats
bundle *args:
    node scripts/bundle.mjs {{args}}

# Write compact untracked web-chat context snapshot to portfolio-sync.txt
sync:
    node scripts/sync.mjs

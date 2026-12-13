set shell := ["bash", "-cu"]

default:
    @just --list

dev:
    pnpm astro dev

check:
    pnpm biome check --write .
    pnpm astro check
    pnpm astro build

prune:
    pnpm knip

preview:
    pnpm astro build && pnpm wrangler dev

upgrade:
    pnpm outdated

push:
    git push origin main

deploy: check
    pnpm wrangler deploy

ship: check push deploy

# Write git diff artifact to portfolio-diff.txt and print size/token stats
diff *args:
    node scripts/diff.mjs {{args}}

# Write XML context bundle to portfolio-context.txt and print size/token stats
bundle *args:
    node scripts/bundle.mjs {{args}}

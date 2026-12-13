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

diff:
    git status --short
    if git rev-parse --verify HEAD~1 >/dev/null 2>&1; then git diff HEAD~1; elif git rev-parse --verify HEAD >/dev/null 2>&1; then git show --stat HEAD; fi

# Write XML context bundle to portfolio-context.txt and print size/token stats
bundle *args:
    node scripts/bundle.mjs {{args}}

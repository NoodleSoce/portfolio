---

name: verify-and-commit
description: "Run the repository verification ladder (`just verify`, `just test-ui`, `just check-pdf`, Rust/WASM checks), review git scope, and create a local-only Conventional Commit. Load before finishing or committing any coding or docs task."
---

# Verify & Commit

Hard pre-commit gate. Never commit or report a task done until every relevant check exits `0` **after the final edit**.

## 1. Verification Ladder

1. **Always:** `just verify`
   - Read-only gate: `pnpm biome ci .`, `pnpm astro check`, `node --test tests/unit/*.test.ts`, `cargo test --locked`, release WASM freshness check against `src/assets/wasm/stm32_env_sim.wasm`, `pnpm knip`, `just check-pdf` (deterministic CV PDF freshness), `just check-og` (deterministic per-route OG PNG freshness), and `pnpm astro build`.
   - If Biome formatting fails, run `just fix` and re-run `just verify`.
2. **UI, theme, accessibility, layout, or CSP changes:** `just test-ui` (or `pnpm playwright test` right after `just verify`).
   - Always test built static output via `astro preview`, never `astro dev`.
3. **Rust simulator changes (`crates/`):** `just wasm` to rebuild `src/assets/wasm/stm32_env_sim.wasm`, then re-run `just verify`.
4. **CV changes (`cv/omar-hamdan-cv.typ` or `src/data/profile.json`):** `just pdf` to update `public/omar-hamdan-cv.pdf` (verify strictly 1 page) and `just check-pdf`.
5. **OG metadata or route card changes (`scripts/og*`, project frontmatter, `src/data/{site,profile.json,labs,domains}`):** `just og` to regenerate `public/og-image.png` and `public/og/**/*.png`, then verify with `just check-og`.

## 2. Scope & Hygiene Review

- Run `git status --short` and `git diff --stat`.
- Confirm only intended slice files are modified or untracked.
- Ensure no `portfolio-diff.txt`, `portfolio-context.txt`, `portfolio-sync.txt`, `test-results/`, or scratch files are staged or tracked.

## 3. Local-Only Conventional Commit

- Stage only the intended slice files and commit on a feature branch (never directly on `main`) with a Conventional Commit (`feat(...)`, `fix(...)`, `chore(...)`, `docs(...)`, `refactor(...)`).
- Stop immediately after committing and report the branch, commit hash, and exact verification commands/results.
- **Strictly forbidden (human-only):** `git push`, `git push --force`, `git reset --hard`, `git rebase -i`, `just push`, and `just ship`.

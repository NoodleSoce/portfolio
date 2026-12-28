---

name: verify-and-commit
description: "Run the repository verification ladder (`just verify`, `just test-ui`, `just check-pdf`, Rust/WASM checks), review git scope, and create a local-only Conventional Commit. Load before finishing or committing any coding or docs task."
---

# Verify & Commit

Hard pre-commit gate. Never commit or report a task done until every relevant check exits `0` **after the final edit**.

## 1. Verification Ladder

1. **Always:** `just verify`
   - Read-only gate: `pnpm biome ci .`, `pnpm astro check`, `node --test tests/unit/*.test.ts`, `cargo test --locked`, release WASM freshness check against `src/assets/wasm/stm32_env_sim.wasm`, `pnpm knip`, `just check-privacy` (non-CV PII guard), `just check-pdf` (deterministic CV PDF freshness), `just check-og` (deterministic per-route OG PNG freshness), and `pnpm astro build`.
   - If Biome formatting fails, run `just fix` and re-run `just verify`.
2. **UI, theme, accessibility, layout, or CSP changes:** `just test-ui` (or `pnpm playwright test` right after `just verify`).
   - Always test built static output via `astro preview`, never `astro dev`.
3. **Rust simulator changes (`crates/`):** `just wasm` to rebuild `src/assets/wasm/stm32_env_sim.wasm`, then re-run `just verify`.
4. **CV changes (`cv/omar-hamdan-cv.typ` or `src/data/profile.json`):** `just pdf` to update `public/omar-hamdan-cv.pdf` (verify strictly 1 page) and `just check-pdf`.
5. **OG metadata or route card changes (`scripts/og*`, project frontmatter, `src/data/{site,profile.json,labs,domains}`):** `just og` to regenerate `public/og-image.png` and `public/og/**/*.png`, then verify with `just check-og`.

## 2. Scope, Co-Operator & Hygiene Review

- Run `git branch --show-current`, `git status --short`, and `git diff --stat`.
- Confirm you are on a feature branch (never `main`) and only intended slice files are modified or untracked — never sweep up unexpected uncommitted edits left by a co-operator (Gemini Desktop Task Mode or Omar).
- Confirm `docs/STATE.md` includes a concise 2–3 line update for this slice in the same commit.
- Ensure no `portfolio-diff.txt`, `portfolio-context.txt`, `portfolio-sync.txt`, `test-results/`, `docs/opus-audit-notes.md`, or scratch/env files are staged or tracked (never use `git add -f`).

## 3. Local-Only Conventional Commit & Handoff

- Stage only the intended slice files and commit on a feature branch (never directly on `main`) with a Conventional Commit (`feat(...)`, `fix(...)`, `chore(...)`, `docs(...)`, `refactor(...)`).
- Stop immediately after committing and print a concise handoff summary (branch name, commit hash, `git diff --stat`, and exact verification commands/results) so Gemini Desktop Task Mode can run a live `review diff` directly on the repo.
- **Strictly forbidden (human-only across ALL agents):** Committing to `main`, `git push`, `git push --force`, `git reset --hard`, `git checkout -- .`, `git clean -fd`, `git rebase -i`, `just push`, and `just ship`.

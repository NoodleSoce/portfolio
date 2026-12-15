---

name: portfolio-verify
description: "Run the repository verification ladder (`just verify`, `just test-ui`, locked Cargo tests, WASM freshness) and verify a clean working tree. Load before declaring any task finished or creating a local commit."
---

# Portfolio Verify

## Verification Ladder

Run the strictest relevant checks **after the final edit**. Never stop on `just fix` without re-running `just verify`.

1. **Baseline gate (always):**
   - `just verify`
   - Strictly read-only: runs `pnpm biome ci .`, `pnpm astro check`, `cargo test --locked` across `crates/*/Cargo.toml`, a release WASM freshness check against `src/assets/wasm/stm32_env_sim.wasm`, `pnpm knip`, and `pnpm astro build`.
   - Must exit `0` without modifying tracked files.
2. **UI, theme, accessibility, or CSP changes:**
   - `just test-ui`
   - Runs `pnpm astro build` and `pnpm playwright test` against `astro preview` on port `4322`.
   - Do not substitute `astro dev`; CSP and built assets only match preview output.
3. **Rust simulator changes:**
   - `cargo test --locked --manifest-path crates/stm32-env-sim/Cargo.toml`
   - When changes affect the shipped binary, run `just wasm` to rebuild `src/assets/wasm/stm32_env_sim.wasm`, then re-run `just verify`.
4. **Formatting / safe lint fixes:**
   - `just fix` runs `pnpm biome check --write .`; always follow with `just verify`.
5. **CV source changes:**
   - `just pdf` compiles `cv/omar-hamdan-cv.typ` to `public/omar-hamdan-cv.pdf`.

## Clean Status Check

- Run `git status --short` and `git diff --stat`.
- Confirm only intended slice files are modified or untracked.
- Ensure no `portfolio-diff.txt`, `portfolio-context.txt`, or scratch files are staged or tracked, and no background dev/preview server was left running.

## Pass Criteria

- Every check exits `0` after the last edit.
- Report the exact commands run and their outcomes before committing locally.

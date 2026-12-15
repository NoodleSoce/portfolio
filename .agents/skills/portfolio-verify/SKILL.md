---

name: portfolio-verify
description: "Run the repository verification ladder and confirm a clean git status."
---

# Portfolio Verify

Use this skill before declaring any change complete or creating a local commit.

## Verification Ladder

Run the strictest relevant checks after the final edit. `just verify` is the read-only baseline; never leave `just fix` as the last step without re-running verification.

1. **Repository gate (always):**
   - `just verify`
   - Runs `pnpm biome ci .`, `pnpm astro check`, `cargo test --locked` for every crate, a release WASM freshness comparison against `src/assets/wasm/stm32_env_sim.wasm`, `pnpm knip`, and `pnpm astro build`.
   - It must finish with zero errors and must not modify tracked files.
2. **UI / theme / accessibility / CSP changes:**
   - `just test-ui`
   - Builds production output and runs the Playwright + axe suite against `astro preview` on port 4322.
   - Do not substitute `astro dev`; CSP and built-asset behavior only match the production build.
3. **Rust simulator changes:**
   - `cargo test --locked --manifest-path crates/stm32-env-sim/Cargo.toml`
   - If behavior or tests affect the shipped binary, run `just wasm` to refresh the committed `.wasm` artifact, then re-run `just verify` so the freshness check passes.
4. **Formatting / lint fixes only:**
   - `just fix` applies Biome writes; re-run `just verify` afterward.
5. **CV source changes:**
   - `just pdf` compiles the Typst source; confirm the expected file under `public/` changed.

## Clean Status Check

- Inspect `git status --short` and `git diff --stat`.
- Confirm only files within the intended slice are modified or added.
- Confirm no stray `portfolio-diff.txt` or `portfolio-context.txt` artifacts are tracked or unintentionally staged.
- Never run remote Git or deploy commands: `git push`, `git push --force`, `git reset --hard`, interactive rebase, `just push`, `just deploy`, and `just ship` are human-only.

## Pass Criteria

- Every command exits 0 with no warnings treated as failures.
- No generated build output, temporary server, or untracked scratch file remains.
- Report the exact commands run and their outcomes before committing locally.

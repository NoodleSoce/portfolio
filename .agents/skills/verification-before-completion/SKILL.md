---

name: verification-before-completion
description: "Enforce the final pre-commit gate: post-edit verification, git scope review, local Conventional Commit, and stop without pushing. Load at the end of every coding or docs task before committing or reporting completion."
---

# Verification Before Completion

Hard pre-commit gate. Do not commit or report a task done until every step below passes **after the final edit**.

## 1. Verify After Final Edit

- Run `just verify` and confirm exit code `0` with zero errors (see `portfolio-verify` for the full ladder).
- Run `just test-ui` whenever UI, responsive layout, themes, accessibility, or CSP changed.
- Run `cargo test --locked --manifest-path crates/stm32-env-sim/Cargo.toml` (and `just wasm` if the shipped binary changed) whenever Rust simulator files changed.
- Never rely on verification runs from before the last edit, weaken checks, or pass `--no-verify`.

## 2. Review Scope

- Run `git status --short` and `git diff --stat`.
- Verify every changed file belongs to the requested slice and no unrelated work was modified.
- Confirm no stray `portfolio-diff.txt`, `portfolio-context.txt`, or scratch artifacts are staged or tracked.
- Only commit generated artifacts when the slice explicitly targets them (e.g., `src/assets/wasm/stm32_env_sim.wasm` or `public/omar-hamdan-cv.pdf`).

## 3. Commit Locally

- Stage only the intended files for the slice.
- Create a Conventional Commit on the current working branch (for example `feat(ui): ...`, `fix(sim): ...`, `docs(agents): ...`) with a concise summary matching the actual diff.

## 4. Stop Without Pushing

- Stop immediately after committing and report the commit hash, branch, and verification results.
- Strictly forbidden (human-only): `git push`, `git push --force`, `git reset --hard`, `git rebase -i`, `just push`, `just deploy`, and `just ship`.

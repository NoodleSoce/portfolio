---

name: verification-before-completion
description: "Enforce final verification, scope review, and local-only Conventional Commit before stopping."
---

# Verification Before Completion

This is a hard pre-commit gate. Do not declare a task complete or create a commit until every step below passes after the final edit.

## 1. Run Exact Checks After the Final Edit

- Always run `just verify` and confirm exit code 0 with zero errors.
- If the slice touched UI, responsive layout, themes, accessibility, or CSP, also run `just test-ui`.
- If the slice touched Rust or WASM, confirm `cargo test --locked --manifest-path crates/stm32-env-sim/Cargo.toml` passes and the committed `.wasm` matches via `just wasm` when needed.
- For docs/skills changes, run `just verify` again after the last text edit. Never rely on results from before the final change.
- Do not suppress failures, weaken checks, or use `--no-verify`.

## 2. Review Scope

- Inspect `git status --short` and `git diff --stat`.
- Confirm every changed file belongs to the requested slice and no unrelated user work was overwritten.
- Confirm no stray `portfolio-diff.txt` or `portfolio-context.txt` artifacts are added or staged.
- Check generated files are not accidentally committed unless the slice explicitly updates a committed artifact such as the WASM binary or CV PDF.

## 3. Commit Locally Only

- Stage only the intended files.
- Create a Conventional Commit on the current working branch, for example:
  - `docs(agents): add README, sync AGENTS/rules drift, add shared .agents/skills`
  - `fix(ui): ...`
- Use a concise message that matches the actual change scope.

## 4. Stop Without Pushing

- After committing, stop immediately and report the commit hash and verification results.
- Never run `git push`, `git push --force`, `git reset --hard`, interactive rebase (`git rebase -i`), `just push`, `just deploy`, or `just ship`; those remote/deploy actions are human-only.

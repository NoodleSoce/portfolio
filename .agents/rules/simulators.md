---
trigger: glob
globs: "src/*/*-sim/**"
description: "Simulator edit batching, fast verification before E2E, and runtime hygiene for STM32, Robot Car, and Debian Server labs."
---

# Simulator Component & Script Standards

- **Batch Edits:** Plan all related changes in a simulator `.astro` or `.ts` file up front and combine multi-hunk edits into a single `edit_file` call (`<= 100` lines per call) instead of sequential micro-patches.
- **Run `just verify-fast` Before E2E:** After editing any file under `src/*/*-sim/**`, run `just verify-fast` (`pnpm biome check && pnpm astro check`) to clear formatting, lint, and strict TypeScript/Astro errors before launching Playwright (`pnpm run test:e2e:one -- tests/e2e/labs.spec.ts` or `just test-ui`).
- **Runtime Hygiene:** Keep Canvas/SVG colors token-driven (zero raw `#hex`/`rgb`/`hsl`), honor `prefers-reduced-motion: reduce` and off-screen `rAF` pause/teardown, and leave zero empty `catch {}` blocks or `TODO`/`FIXME` stubs.
- **Scope Discipline:** Reserve full `just verify` for final pre-PR sign-off after unit tests and targeted lab E2E checks pass.

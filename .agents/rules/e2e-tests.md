---
trigger: glob
globs: "tests/**"
description: "Targeted single-spec Playwright iteration before full suite or closeout verification."
---

# E2E & Unit Test Standards

- **Target One Spec First:** While developing or debugging browser tests under `tests/e2e/`, build once if `dist/` changed and run `pnpm run test:e2e:one -- <spec>` (for example, `pnpm run test:e2e:one -- tests/e2e/labs.spec.ts`) until green before running the full `just test-ui` suite or `just verify` closeout gate.
- **Typecheck Before Browsers:** Run `just verify-fast` after editing test or helper files so Biome and strict TypeScript issues fail fast before spinning up `astro preview` and Chromium.
- **Resilient Assertions:** Prefer `data-testid` (`testIdAttribute: "data-testid"`) and ARIA role/label locators over brittle DOM/CSS chains, keep zero disabled axe rules, and reuse `DESKTOP_FIT_VIEWPORTS` / `expectFitsDesktopViewport` from `tests/e2e/helpers.ts` for viewport-fit checks.

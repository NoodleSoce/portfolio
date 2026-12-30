---

name: webapp-testing
description: "Write and run Playwright + axe UI, theme, accessibility, and CSP tests against the built Astro preview server. Load when adding, debugging, or running browser tests under `tests/`."
---

# Webapp Testing

## Harness Rules

- Browser E2E/a11y tests live in `tests/e2e/` (`helpers.ts`, `routes-a11y.spec.ts`, `home.spec.ts`, `labs.spec.ts`, `seo-privacy.spec.ts`; `@playwright/test` + `@axe-core/playwright`); pure-TypeScript unit/physics tests live in `tests/unit/*.test.ts` (`node --test`, ignored by Playwright via `playwright.config.ts`).
- Always test built static output via `astro preview` on port `4322` (`reuseExistingServer: false`), never `astro dev`.
- Run `just test-ui` (builds + runs Playwright), or `pnpm playwright test` directly after `just verify`. Pass `--grep` while iterating, then run the full suite before finishing.

## Required Coverage

- Active route matrix in `tests/e2e/helpers.ts` (`ROUTES`, 10 routes): `/`, `/about`, `/projects`, `/projects/stm32-env-monitor`, `/projects/robot-car`, `/projects/debian-home-server`, `/labs`, `/labs/stm32-env-monitor`, `/labs/robot-car-sim`, `/404`.
- Test every route across desktop (`1440x900`) and mobile (`390x844`), and both `light` and `dark` color schemes (`html[data-theme]`).
- Assert HTTP `200` and wait deterministically for fonts, interactive benches (`data-state="ready"` / `data-sim-state="ready"`), and a paint frame — avoid arbitrary `waitForTimeout` sleeps.

## Runtime Errors, CSP & Accessibility

- Collect `console` errors, `pageerror` exceptions, console CSP messages, and DOM `securitypolicyviolation` events (`window.__cspViolations`); assert all four arrays are empty.
- Run `AxeBuilder` with tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` with **zero disabled axe rules**. Never disable rules to hide regressions.

## Targeted Spec Loop

- Iterate on one spec file with `pnpm run test:e2e:one tests/e2e/<file>.spec.ts` (`playwright test --max-failures=1`) to stop on the first failing assertion.
- Narrow further with `-g "<test title>"` while fixing selector or layout regressions.
- Prefer `data-testid` (`testIdAttribute: 'data-testid'`) and ARIA role/label locators over brittle CSS chains.
- Run the full `just test-ui` suite once the targeted spec is green.

## Verification

- Finish with `just verify` and `pnpm playwright test`.
- Confirm `test-results/` is not staged or committed.

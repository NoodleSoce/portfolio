---

name: webapp-testing
description: "Write and run Playwright + axe UI, theme, accessibility, and CSP tests against the built Astro preview server. Load when adding, debugging, or running browser tests under `tests/`."
---

# Webapp Testing

## Harness Rules

- Tests live in `tests/` and use `@playwright/test` with `@axe-core/playwright`.
- Always test the built static output via `astro preview`, never `astro dev`. `playwright.config.ts` starts `pnpm astro preview --host 127.0.0.1 --port 4322 --ignore-lock` with `reuseExistingServer: false`.
- Run `just test-ui` (`pnpm astro build` + `pnpm playwright test`). Pass focused args while iterating (e.g., `just test-ui tests/ui.spec.ts` or `just test-ui --grep "/labs"`), then run the full suite before finishing.

## Required Coverage

- Current route matrix in `tests/ui.spec.ts`: `/`, `/projects/stm32-env-monitor`, `/labs/stm32-env-monitor` (add new key routes as they land).
- Test every route across both viewports: desktop `1440x900` and mobile `390x844`.
- Test both `light` and `dark` schemes via `page.emulateMedia({ colorScheme: theme })` and assert `html[data-theme]`.
- Assert HTTP `200` and wait for `networkidle` plus a short settle window (`250 ms`) so canvases, theme observers, and WASM finish initializing.

## Runtime Errors & CSP

- Collect `console` errors, `pageerror` exceptions, console CSP messages, and DOM `securitypolicyviolation` events (via `page.addInitScript` recording into `window.__cspViolations`).
- Assert all four arrays are empty on every route/viewport/theme cell.

## Accessibility (axe)

- Run `AxeBuilder` with tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and assert zero violations with route/viewport/theme diagnostics in failure messages.
- Never add new axe rule exclusions to hide regressions; only existing `TODO(Slice 3C)` exclusions remain until resolved.

## Verification

- Run `just test-ui` and `just verify` after test or UI/CSP edits.
- Confirm `test-results/` is not staged or committed.

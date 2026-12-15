---

name: webapp-testing
description: "Write and run Playwright plus axe tests against the built Astro preview server."
---

# Webapp Testing

Use this skill when adding or running browser tests in `tests/`.

## Test Harness Rules

- Tests live in `tests/` and use `@playwright/test` with `@axe-core/playwright`.
- Always test the built site through `astro preview`, never `astro dev`. The Playwright config starts `astro preview --host 127.0.0.1 --port 4322` with `reuseExistingServer: false`.
- Run the suite with `just test-ui` (build + Playwright). Pass focused arguments with `just test-ui tests/ui.spec.ts` or a grep filter when iterating, then run the full suite before completion.

## Required Coverage

- Run each route across both viewports:
  - Desktop `1440x900`
  - Mobile `390x844`
- Run each combination in Light and Dark color schemes, setting the theme with `page.emulateMedia({ colorScheme: theme })` and asserting `html[data-theme]`.
- Assert HTTP 200 for each route and wait for network idle plus a short settle frame for themes, canvases, and WASM initialization.

## Error & CSP Assertions

- Collect `console` errors, `pageerror` exceptions, and CSP signals for every test.
- Install an init script that records `securitypolicyviolation` events on `window.__cspViolations`.
- Assert all four arrays are empty: console errors, page errors, console CSP messages, and DOM CSP violations.

## Accessibility (axe)

- Run axe with WCAG tags `wcag2a`, `wcag2aa`, `wcag21a`, and `wcag21aa`.
- Assert `axeResults.violations` is empty and include route, viewport, theme, and violation summaries in failure messages.
- Do not add new axe rule exclusions to silence regressions; existing TODOs track known temporary exclusions.

## Verification

- After test edits or UI/CSP changes, run `just test-ui` and `just verify`.
- Confirm no `test-results/` artifacts or scratch files are staged before committing locally.

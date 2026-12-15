---

name: web-design-guidelines
description: "Apply portfolio UI, accessibility, responsive, motion, and CSS isolation invariants."
---

# Web Design Guidelines

Use this skill for any component, layout, style, or interaction change in the portfolio.

## Accessibility & Readability

- Target WCAG 2.1 AA contrast at minimum; check perceptual contrast (APCA) when adjusting OKLCH tokens, especially muted text and control borders in both themes.
- Keep readable UI text at `>= 12px`; avoid shrinking labels, captions, or telemetry readouts below that floor.
- Interactive chrome controls and links must have `>= 44px` touch targets with clear spacing.
- Maintain semantic landmarks, logical heading order, keyboard `Tab`/`Enter` operation, skip link, and visible `:focus-visible` outlines.
- Use appropriate ARIA only when native semantics cannot express state; ensure accessible names match visible labels.

## Visual & Motion Details

- Use `tabular-nums` for changing numbers, timers, counters, coordinates, and measurements so layouts do not jitter.
- Respect `@media (prefers-reduced-motion: reduce)` with non-animated or minimal-motion fallbacks for transitions, canvas motion, and scroll effects.
- Preserve the Drafting Bench visual language: precision radii, 1px hairline borders, OKLCH tokens with `light-dark()`, no raw `#hex`/`rgb()`/`hsl()`, and no `!important`.
- Prefer Tailwind CSS v4 `@theme` utilities over piling up `[var(--...)]` arbitrary classes.
- Use CSS `@scope` for component isolation where scoped selectors prevent leakage instead of global overrides.

## Component Hygiene

- Keep reusable chrome controls consistent in sizing, border weight, and focus treatment.
- Avoid layout shifts by reserving space for telemetry, counters, and status text; use stable `tabular-nums` widths where appropriate.
- Decorative canvases or grids must be hidden from assistive technology and provide equivalent text context nearby.

## Responsive & Theme Checks

- Verify layouts at desktop `1440x900` and mobile `390x844` with zero horizontal overflow.
- Test Light (Drafting Paper) and Dark (Anodized Carbon) modes and confirm zero-flicker reload.
- Confirm Astro `@view-transition` remains native; do not add `ClientRouter` or Lenis.
- Run `just verify` and `just test-ui` for visual, theme, accessibility, or CSP changes.

---

name: web-design-guidelines
description: "Apply Drafting Bench UI, accessibility, responsive layout, reduced-motion, and CSS isolation standards. Load whenever building or modifying Astro pages, layouts, components, or stylesheets under `src/`."
---

# Web Design Guidelines

## Accessibility & Contrast

- Meet WCAG 2.1 AA contrast at minimum; check perceptual contrast (APCA) when tuning OKLCH tokens, especially muted ink and control borders in both themes.
- Keep readable UI copy at `>= 12px`; do not shrink labels, captions, or telemetry readouts below that floor.
- Give interactive chrome controls and links `>= 44px` touch targets with clear spacing.
- Maintain semantic landmarks (`header`, `nav`, `main`, `footer`), logical heading hierarchy, keyboard `Tab`/`Enter` support, skip link, and visible `:focus-visible` outlines.
- Prefer native HTML semantics over ARIA; ensure accessible names match visible labels. Hide decorative canvases/grids from assistive tech (`aria-hidden="true"`) with equivalent nearby text context.

## Layout, Motion & Styling

- Use `tabular-nums` and reserve stable widths for live numbers, timers, counters, and telemetry to avoid layout jitter.
- Honor `@media (prefers-reduced-motion: reduce)` for CSS transitions, canvas animation loops, and scroll behavior.
- Follow Drafting Bench styling: 1px hairline borders, precision radii (`--radius-sm`/`md`/`lg`), OKLCH `light-dark()` tokens, `@theme inline` utilities from `src/styles/global.css`, zero raw `#hex`/`rgb()`/`hsl()`, and zero `!important`.
- Use CSS `@scope` when component-level selector isolation prevents global cascade leakage.
- Keep native `@view-transition { navigation: auto; }`; never add `ClientRouter` or Lenis.

## Responsive & Theme Verification

- Check desktop (`1440x900`) and mobile (`390x844`) with zero horizontal overflow.
- Check Light (Drafting Paper) and Dark (Anodized Carbon) themes, including zero-flicker reload.
- Run `just verify` and `just test-ui` after visual, theme, accessibility, or CSP changes.

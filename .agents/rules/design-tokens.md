---

trigger: glob
globs: "src/styles/**, src/components/**, src/layouts/**"
description: "Enforce Drafting Bench OKLCH design tokens, accessibility, and CSS invariants."
---

# Drafting Bench Design System Rules

- **Color system:** Use semantic CSS custom properties from `src/styles/tokens.css` (`--bg-canvas`, `--bg-surface`, `--bg-elevated`, `--border-subtle`, `--border-strong`, `--text-primary`, `--text-secondary`, `--text-muted`, `--accent-primary`, `--accent-subtle`) powered by `light-dark(oklch(...), oklch(...))`.
- **Tailwind v4 tokens:** Use `@theme inline` utilities mapped in `src/styles/global.css` (`bg-canvas`, `bg-surface`, `bg-elevated`, `border-border-subtle`, `border-border-strong`, `text-ink-primary`, `text-ink-secondary`, `text-ink-muted`, `text-accent`, `bg-accent-subtle`). Avoid piling up arbitrary `[var(--...)]` classes when a theme utility exists.
- **No raw colors:** Never write hardcoded `#hex`, `rgb()`, `rgba()`, `hsl()`, or `hsla()` values. Use `oklch(...)` or `color-mix(in oklab, ...)` for warm/cool tints and composed shades.
- **No `!important`:** Never use `!important` anywhere in CSS or `<style>` blocks.
- **Instrument tokens:** `--bench-screen`, `--bench-grid`, `--bench-phosphor`, `--bench-trigger`, and `--bench-ink` are dual-mode `light-dark()` instrument tokens for interactive lab benches and technical diagrams (Light: Drafting Paper plotter palette; Dark: Anodized Carbon oscilloscope palette).
- **Geometry & typography:** Preserve precision radii (`--radius-sm: 2px`, `--radius-md: 4px`, `--radius-lg: 6px`), 1px hairline borders, and `--font-display` / `--font-body` / `--font-mono`. Typography is migrating from Geist to IBM Plex Sans + IBM Plex Mono via Astro 7 native `fonts` API (`fontProviders.npm({ remote: false })`).
- **Accessibility:** Interactive chrome controls and links must have `>= 44px` hit areas, visible `:focus-visible` outlines, and clean `@media (prefers-reduced-motion: reduce)` fallbacks.
- **Verification:** Run read-only `just verify`; run `just test-ui` for UI, theme, accessibility, or CSP changes.

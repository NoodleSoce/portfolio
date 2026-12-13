---

trigger: glob
globs: "src/styles/**, src/components/**, src/layouts/**"
description: "Enforce Drafting Bench OKLCH design tokens, accessibility, and CSS invariants."
---

# Drafting Bench Design System Rules

- **Color system:** Use semantic CSS custom properties from `src/styles/tokens.css` (`--bg-canvas`, `--bg-surface`, `--bg-elevated`, `--border-subtle`, `--border-strong`, `--text-primary`, `--text-secondary`, `--text-muted`, `--accent-primary`, `--accent-subtle`) powered by `light-dark(oklch(...), oklch(...))`.
- **No raw colors:** Never write hardcoded `#hex`, `rgb()`, `rgba()`, `hsl()`, or `hsla()` values. Use `oklch(...)` or `color-mix(in oklch, ...)` when composing shades.
- **No `!important`:** Never use `!important` anywhere in CSS or `<style>` blocks.
- **Instrument tokens:** `--bench-screen`, `--bench-grid`, `--bench-phosphor`, `--bench-trigger`, and `--bench-ink` are dual-mode `light-dark()` instrument tokens for Live Bench (Light: Drafting Paper plotter palette; Dark: Anodized Carbon oscilloscope palette).
- **Geometry & typography:** Preserve precision radii (`--radius-sm: 2px`, `--radius-md: 4px`, `--radius-lg: 6px`), 1px hairline borders, and `--font-display` / `--font-body` / `--font-mono`.
- **Accessibility:** Interactive chrome controls and links must have `>= 44px` hit areas, visible `:focus-visible` outlines, and clean `@media (prefers-reduced-motion: reduce)` fallbacks.

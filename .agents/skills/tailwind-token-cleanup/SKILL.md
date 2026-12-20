---

name: tailwind-token-cleanup
description: "Replace arbitrary CSS variable classes (`[var(--...)]`) with Tailwind v4 `@theme inline` utilities while preserving OKLCH and `light-dark()` invariants. Load when refactoring markup classes, styles, or design tokens in `src/`."
---

# Tailwind Token Cleanup

## Existing `@theme inline` Utilities (`src/styles/global.css`)

Check `src/styles/tokens.css` and `src/styles/global.css` first. Already mapped utilities:

- **Surfaces:** `--color-canvas` (`bg-canvas`), `--color-surface` (`bg-surface`), `--color-elevated` (`bg-elevated`)
- **Borders:** `--color-border-subtle` (`border-border-subtle`), `--color-border-strong` (`border-border-strong`)
- **Text:** `--color-ink-primary` (`text-ink-primary`), `--color-ink-secondary` (`text-ink-secondary`), `--color-ink-muted` (`text-ink-muted`)
- **Accent:** `--color-accent` (`text-accent`, `bg-accent`, `border-accent`), `--color-accent-subtle` (`bg-accent-subtle`)
- **Fonts & Radii:** `--font-display`, `--font-body`, `--font-mono`, `--radius-sm`, `--radius-md`, `--radius-lg`

## Workflow

1. Replace arbitrary classes like `bg-[var(--bg-surface)]`, `text-[var(--text-muted)]`, or `border-[var(--border-subtle)]` with the matching `@theme inline` utility (`bg-surface`, `text-ink-muted`, `border-border-subtle`).
2. If a semantic token in `src/styles/tokens.css` is reused repeatedly without a theme mapping, add it to `@theme inline` in `src/styles/global.css` rather than duplicating `[var(--...)]`.
3. Keep all semantic colors dual-mode via `light-dark(oklch(...), oklch(...))` so Light (Drafting Paper) and Dark (Anodized Carbon) work without JS class toggles.
4. Use `color-mix(in oklab, ...)` for warm/cool tints and translucent derivatives; avoid introducing hue-shifting `in oklch` mixes.
5. Preserve state variants (`hover:`, `focus-visible:`, `aria-*`, `data-*`) and check scripts/styles before removing any unused custom property.

## Hard Bans

- No `!important` in CSS, `<style>` blocks, or utility classes (`!bg-...`).
- No raw `#hex`, `rgb()`, `rgba()`, `hsl()`, or `hsla()` values.
- No `tailwind.config.*`, `@astrojs/tailwind`, ESLint, or Prettier (Tailwind CSS v4 runs via `@tailwindcss/vite`).

## Verification

- Run `just verify` after edits.
- Run `just test-ui` when visual styling, themes, contrast, or layout changed.

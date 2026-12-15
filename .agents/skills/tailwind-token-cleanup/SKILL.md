---

name: tailwind-token-cleanup
description: "Migrate arbitrary CSS variable classes to Tailwind v4 @theme utilities while preserving OKLCH token rules."
---

# Tailwind Token Cleanup

Use this skill when cleaning markup or styles that rely on arbitrary `[var(--...)]` values or drifted color syntax.

## Workflow

1. Inspect `src/styles/tokens.css` and `src/styles/global.css` to find existing `@theme` mappings and semantic tokens.
2. Map semantic tokens to `@theme` namespaces so Tailwind generates utilities:
   - Colors: `--color-*` (for example `--color-bg-canvas` -> `bg-bg-canvas`)
   - Fonts: `--font-display`, `--font-body`, `--font-mono`
   - Radii: `--radius-sm`, `--radius-md`, `--radius-lg`
3. Replace repeated arbitrary classes such as `bg-[var(--bg-surface)]`, `text-[var(--text-muted)]`, or `border-[var(--border-subtle)]` with the generated `@theme` utility.
4. Keep tokens semantic and dual-mode. Color tokens must use `light-dark(oklch(...), oklch(...))` so Light (Drafting Paper) and Dark (Anodized Carbon) both work without JavaScript.
5. Keep `color-mix(in oklab, ...)` for warm/cool tints and translucent derivatives. Do not switch those compositions to `in oklch` during cleanup.
6. Do not introduce `tailwind.config.*`, `@astrojs/tailwind`, ESLint, or Prettier; Tailwind CSS v4 runs through `@tailwindcss/vite`.

## Hard Bans

- No `!important` in CSS, `<style>` blocks, or markup.
- No raw `#hex`, `rgb()`, `rgba()`, `hsl()`, or `hsla()` values; use OKLCH tokens or `color-mix(in oklab, ...)`.
- Do not delete a token that is still referenced or relied on by scripts/themes.
- Do not replace semantic tokens with one-off arbitrary palette values.

## Guardrails

- Preserve class ordering and state variants (`hover:`, `focus-visible:`, `aria-*`, `data-*`) when swapping arbitrary values for generated utilities.
- Keep both themes working by checking semantic token names rather than adding per-theme classes in markup.
- Prefer deleting duplicate helper classes over keeping both a raw variable and a generated utility.

## Verification

- Run `just verify` after edits.
- Run `just test-ui` when visual, theme, contrast, or accessibility behavior changed.
- Check both Light and Dark modes and confirm zero horizontal overflow at desktop and mobile widths.

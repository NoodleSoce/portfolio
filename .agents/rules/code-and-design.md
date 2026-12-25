---

trigger: glob
globs: "src/**"
description: "Drafting Bench OKLCH design tokens, accessibility, Astro 7 static MPA, TypeScript, CSP, CV build, and tracked-state standards."
---

# Code & Design Standards

## Architecture & Tooling

- **Static MPA:** Keep `output: "static"` on Astro 7.x + Vite 8/Rolldown and native `@view-transition { navigation: auto; }`. Never add `ClientRouter`, Lenis, `@astrojs/tailwind`, `tailwind.config.*`, ESLint, or Prettier.
- **TypeScript strictness:** Satisfy `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes`. Use `@components/*`, `@layouts/*`, `@scripts/*`, `@styles/*`, `@data/*`, `@assets/*`, and `@firmware/*` aliases instead of deep relative imports.
- **Current homepage modules:** `src/pages/index.astro` mounts `src/components/home/WorkbenchHero.astro` (`src/scripts/home/workbench-hero.ts`, `src/scripts/workbench/`, with Hero CTAs), `src/components/home/WorkSelector.astro` (`src/scripts/home/work-selector.ts`), and `src/components/home/BusinessCard3D.astro` (`src/scripts/home/business-card-3d.ts`, `max-w-[34rem]`, ~1.58:1 ID-1 card paired with the Availability & Spec block) on `BaseLayout` with visible `<Navbar />`, `Person` JSON-LD, and per-route OG cards. Only the future custom-domain swap and post-install Debian server measurements remain queued in `docs/STATE.md` — do not treat them as implemented.
- **CSP discipline:** Keep `security.csp` free of `'unsafe-inline'` scripts. Any `<script is:inline>` must register its SHA-256 hash via `Astro.csp?.insertScriptHash(...)`. Prefer bundled `<script>` tags unless pre-paint execution is required. Resolve Canvas 2D colors via hidden CSS token probe elements (as in `WorkbenchHero.astro`) rather than hardcoded hex/rgb values.
- **Conditional assets:** Render equations as native MathML at build time (zero KaTeX CSS or font assets) and load heavy client modules (such as future Three.js via dynamic `import()`) strictly on the routes that use them.
- **Deterministic Typst builds & gates:** `just pdf` unpacks pinned `@fontsource` IBM Plex WOFF1 files into static TTFs and compiles `cv/omar-hamdan-cv.typ` with `--root . --ignore-system-fonts --ignore-embedded-fonts` and a fixed creation timestamp; `just og` renders per-route `1200×630` OG PNG cards (`public/og-image.png`, `public/og/**/*.png`) with the same pinned fonts. Both `just check-pdf` and `just check-og` run inside `just verify` and check byte equality.
- **Tracked state:** Every coding slice must append or update 2–3 lines in `docs/STATE.md` inside the same feature commit.

## Drafting Bench Styling & Tokens

- **OKLCH dual-mode colors:** Use semantic CSS custom properties from `src/styles/tokens.css` powered by `light-dark(oklch(...), oklch(...))` and mapped via `@theme inline` in `src/styles/global.css` (`bg-canvas`, `bg-surface`, `bg-elevated`, `border-border-subtle`, `border-border-strong`, `text-ink-primary`, `text-ink-secondary`, `text-ink-muted`, `bg-accent`, `text-accent-text`, `bg-accent-subtle`).
- **Split orange accent:** Use vivid `--accent-primary` (`bg-accent`, `border-accent`) for non-text accents and AA-compliant `--accent-text` (`text-accent-text`) for accent text/links on Drafting Paper.
- **Hard bans:** Never write raw `#hex`, `rgb()`, `rgba()`, `hsl()`, or `hsla()` colors, never use `!important`, and avoid arbitrary `[var(--...)]` classes when an `@theme inline` utility exists. Use `color-mix(in oklab, ...)` for warm/cool tints.
- **Typography & geometry:** Use IBM Plex Sans + IBM Plex Mono via Astro 7 native `fonts` API (`fontProviders.npm({ remote: false })`, zero external font requests). Keep `tabular-nums` on live telemetry and isolate embedded widgets inside articles via `@scope (.datasheet-prose) to (.not-prose)` in `.css` files (never inside component `<style>` blocks).

## Accessibility & Responsive Layout

- **Contrast & sizing:** Meet WCAG 2.1 AA with zero disabled axe rules, `>= 12px` readable UI copy floor, and `>= 44px` hit areas on interactive chrome controls and links.
- **Semantics & motion:** Maintain landmarks (`header`, `nav`, `main`, `footer`), logical heading hierarchy, keyboard `Tab`/`Enter` support, skip link, visible `:focus-visible` rings, and real `prefers-reduced-motion: reduce` handling in both CSS and JS animation loops (including disabling 3D perspective/drag motion where applicable).
- **Viewports & themes:** Verify zero horizontal overflow at desktop (`1440x900`) and mobile (`390x844`) across Light (Drafting Paper) and Dark (Anodized Carbon) with zero-flicker theme persistence.

---

trigger: glob
globs: "src/**/*.ts, src/**/*.astro"
description: "TypeScript, Astro 7 MPA, CSP, and tooling invariants for application code."
---

# Engineering Standards

- **TypeScript strictness:** All code must satisfy `strict: true`, `noUncheckedIndexedAccess: true`, and `exactOptionalPropertyTypes: true`. Use `@components/*`, `@layouts/*`, `@scripts/*`, `@styles/*`, `@data/*`, and `@assets/*` aliases instead of deep relative imports.
- **Static MPA architecture:** Keep `output: "static"` and native `@view-transition { navigation: auto; }`. Do not add `ClientRouter` or Lenis. Never add `@astrojs/tailwind` or `tailwind.config.*`.
- **Tailwind v4 & tokens:** Use `@tailwindcss/vite` and `@theme inline` utilities backed by OKLCH tokens; avoid arbitrary `[var(--...)]` buildup and never use `!important` or raw `#hex`/`rgb()`/`hsl()` colors.
- **CSP discipline:** Keep `security.csp` clean with zero `'unsafe-inline'` scripts. Any `<script is:inline>` must have its SHA-256 hash computed and registered with `Astro.csp?.insertScriptHash(...)`. Prefer bundled `<script>` tags whenever execution before paint is not required.
- **Semantics & accessibility:** Use semantic HTML5 landmarks (`header`, `nav`, `main`, `footer`), proper heading hierarchy, and descriptive `aria-*` attributes.
- **Tooling hygiene:** Use Biome v2 only (never ESLint or Prettier). Keep `just verify` passing read-only with zero errors or unused exports/files; use `just fix` only when intentionally applying formatting/lint fixes. Run `just test-ui` for UI/CSP changes and `just wasm` after Rust simulator source changes.
- **Rust & WASM:** Keep `crates/stm32-env-sim` `no_std`-friendly (`#![cfg_attr(target_arch = "wasm32", no_std)]`). After Rust changes, run tests via `cargo test --locked --manifest-path crates/stm32-env-sim/Cargo.toml` and refresh the committed artifact with `just wasm`.

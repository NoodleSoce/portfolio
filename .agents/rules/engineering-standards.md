---

trigger: glob
globs: "src/**/*.ts, src/**/*.astro"
description: "TypeScript, Astro 7 MPA, CSP, and tooling invariants for application code."
---

# Engineering Standards

- **TypeScript strictness:** All code must satisfy `strict: true`, `noUncheckedIndexedAccess: true`, and `exactOptionalPropertyTypes: true`. Use `@components/*`, `@layouts/*`, `@scripts/*`, `@styles/*`, `@data/*`, and `@assets/*` aliases instead of deep relative imports.
- **Static MPA architecture:** Keep `output: "static"` and native `@view-transition { navigation: auto; }`. Do not add `ClientRouter` or Lenis.
- **CSP discipline:** Keep `security.csp` clean with zero `'unsafe-inline'`. Any `<script is:inline>` must have its SHA-256 hash computed and registered with `Astro.csp?.insertScriptHash(...)`. Prefer bundled `<script>` tags whenever execution before paint is not required.
- **Semantics & accessibility:** Use semantic HTML5 landmarks (`header`, `nav`, `main`, `footer`), proper heading hierarchy, and descriptive `aria-*` attributes.
- **Tooling hygiene:** Keep `pnpm biome check .`, `pnpm astro check`, `pnpm astro build`, and `pnpm knip` passing with zero errors or unused exports/files.

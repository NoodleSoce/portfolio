# AGENTS.md — Omar Hamdan Portfolio

## Project Map

- `src/styles/`: `tokens.css` (Drafting Bench OKLCH `light-dark()` tokens), `global.css` (Tailwind v4 `@theme inline` mappings and base rules), `prose.css` (MDX/datasheet typography, `@scope`, print CSS).
- `src/data/`: `site.ts` (identity, AUS `COE 497` status, nav, contact channels), `projects.ts` (shared project status labels and domain accent tokens).
- `src/layouts/`: `BaseLayout.astro` (HTML5 shell, SEO/OG, IBM Plex fonts, CSP hash registration, `<slot name="head" />`), `ArticleLayout.astro` (datasheet chrome, TOC, conditional KaTeX CSS).
- `src/components/chrome/`: `Navbar.astro`, `Footer.astro`, `ThemeToggle.astro` (`>= 44px` targets, 1px borders).
- `src/components/ui/`: Shared primitives (`Badge.astro`, `ButtonLink.astro`, `CornerMarks.astro`, `PageHeader.astro`).
- `src/components/datasheet/` & `src/components/diagrams/`: `ProjectCard.astro`, `SpecHeader.astro`, `TableOfContents.astro`, and zero-JS token-driven SVG diagrams (`Stm32SignalChain`, `HomelabTopology`, `RobotCarControlArchitecture`).
- `src/components/stm32-sim/` & `src/scripts/stm32-sim/`: `Stm32EnvBench.astro` and split controller modules (`types`, `presets`, `audio`, `wasm`, `controller`).
- `src/components/robot-car-sim/` & `src/scripts/robot-car-sim/`: `RobotCarBench.astro` and `physics.ts`, `renderer.ts`, `controller.ts`.
- `src/pages/`: `index.astro`, `projects/`, `labs/` (`index`, `stm32-env-monitor`, `robot-car-sim`), `about.astro`, `404.astro`.
- `crates/stm32-env-sim/` & `src/assets/wasm/stm32_env_sim.wasm`: Zero-dep `no_std` Rust-WASM STM32L476RG behavioral model crate and committed 1-page WASM artifact.
- `cv/omar-hamdan-cv.typ` & `public/omar-hamdan-cv.pdf`: Typst source and compiled 1-page public CV PDF.
- `scripts/context.mjs`: Unified Node 24+ web-chat context exporter (`just ctx <sync|diff|bundle>`).
- `tests/unit/` & `tests/ui.spec.ts`: Node native unit tests (`node --test`) and Playwright + axe browser suite across all 10 routes (zero disabled axe rules).
- `.agents/`: Auto-loaded rules (`code-and-design.md`, `content-and-truth.md`) and shared skills (`verify-and-commit`, `webapp-testing`, `rust-test-writer`).

## Stack Invariants

- Astro 7.x static MPA (`output: "static"`), Vite 8/Rolldown, Tailwind CSS v4 via `@tailwindcss/vite` (never `@astrojs/tailwind` or `tailwind.config.*`).
- Native `@view-transition { navigation: auto; }` only; never add `ClientRouter` or Lenis.
- Tailwind v4 `@theme inline` utilities backed by Drafting Bench OKLCH `light-dark()` tokens; zero raw `#hex`/`rgb`/`hsl`, zero `!important`, `color-mix(in oklab, ...)` for warm/cool tints.
- Typography: IBM Plex Sans + IBM Plex Mono via Astro 7 native `fonts` API (`fontProviders.npm({ remote: false })`).
- Native `security.csp`: register any `<script is:inline>` hash via `Astro.csp?.insertScriptHash`; `scriptDirective` allows `'wasm-unsafe-eval'`; gate heavy page assets (such as KaTeX CSS via `math: true`).
- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) with `@*` path aliases.
- Biome v2 only (never ESLint or Prettier); `pnpm knip` must exit 0.
- Cloudflare Workers Static Assets (`wrangler.jsonc`, `assets.directory: "./dist"`, `not_found_handling: "404-page"`), deployed via global `wrangler`.
- Ground truth & privacy rules live in `.agents/rules/content-and-truth.md`: `STM32L476RG` behavioral model (no register-accurate overclaims), phone omitted everywhere, `omarmaherh@tutamail.com` on website only, `GPA: 3.28/4.00` on CV PDF only.
- Shell environment: CachyOS Linux with `fish` shell; never emit raw bash heredocs.

## `just` Commands

- `just dev` — Start local Astro dev server.
- `just verify` — Strictly read-only gate: Biome CI, Astro check, Node unit tests, locked Rust tests, WASM freshness check, Knip, Astro build, and non-math KaTeX guard.
- `just fix` — Apply Biome formatting and safe lint fixes.
- `just test-ui [args]` — Build site and run Playwright + axe UI suite against `astro preview`.
- `just wasm` — Test `crates/stm32-env-sim`, build release WASM, and update `src/assets/wasm/stm32_env_sim.wasm`.
- `just pdf` / `just check-pdf` — Compile `cv/omar-hamdan-cv.typ` to `public/omar-hamdan-cv.pdf` (or verify compilation read-only).
- `just preview` — Build and serve locally via global `wrangler dev`.
- `just ctx <sync|diff|bundle> [args]` — Export web-chat context (`portfolio-sync.txt`, `portfolio-diff.txt`, or `portfolio-context.txt`).
- Human-only (never run by agents): `just push`, `just ship`.

## Local Git Rules

- Agents may create local Conventional Commits on feature branches (never directly on `main`) only after `just verify` (and `just test-ui` for UI/CSP changes) passes cleanly.
- Strictly forbidden for agents: `git push`, `git push --force`, `git reset --hard`, `git rebase -i`, `just push`, and `just ship`.

## Shared Repo Skills (`.agents/skills/`)

- `verify-and-commit` — Verification ladder, git scope check, and local-only Conventional Commit gate.
- `webapp-testing` — Playwright + axe UI, theme, accessibility, and CSP testing against `astro preview`.
- `rust-test-writer` — Deterministic `no_std`-friendly Rust unit tests under `crates/`.

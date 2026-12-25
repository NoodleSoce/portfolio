# AGENTS.md — Omar Hamdan Portfolio

## Project Map

- `docs/STATE.md`: Git-owned project state, 6-phase overhaul checklist, locked decisions, shipped history, and 3-lane model routing.
- `src/styles/`: `tokens.css` (Drafting Bench OKLCH `light-dark()` tokens), `global.css` (Tailwind v4 `@theme inline` mappings and base rules), `prose.css` (MDX/datasheet typography, `@scope`, print CSS).
- `src/data/`: `site.ts` (site metadata, nav, public links — zero email), `profile.json` & `profile.ts` (single-source AUS `COE 497` identity/status, coursework, skills, honors shared with `cv/omar-hamdan-cv.typ`), `domains.ts` (domain keys, labels, accent tokens), `labs.ts` (interactive lab catalog), `projects.ts` (shared project status labels and `WorkSelector` catalog).
- `src/layouts/`: `BaseLayout.astro` (HTML5 shell, SEO/OG, IBM Plex fonts, CSP hash registration, `<slot name="head" />`), `ArticleLayout.astro` (datasheet chrome, TOC).
- `src/lib/`: `markdown-plugins.mjs` (Sätteri HAST plugins: build-time KaTeX `output: "mathml"` and table scroll wrapper).
- `src/components/chrome/`: `Navbar.astro`, `Footer.astro`, `ThemeToggle.astro` (`>= 44px` targets, 1px borders).
- `src/components/ui/`: Shared primitives (`Badge.astro`, `ButtonLink.astro`, `CornerMarks.astro`, `PageHeader.astro`).
- `src/components/datasheet/` & `src/components/diagrams/`: `ProjectCard.astro`, `SpecHeader.astro`, `TableOfContents.astro`, and zero-JS token-driven SVG diagrams (`Stm32SignalChain.astro`, `HomelabTopology.astro`, `RobotCarControlArchitecture.astro`).
- `src/components/home/`: Homepage sections `WorkbenchHero.astro`, `WorkSelector.astro`, `WorkSchematic.astro`, `WorkIcon.astro`, and `BusinessCard3D.astro`.
- `src/components/stm32-sim/` & `src/components/robot-car-sim/`: `Stm32EnvBench.astro` and `RobotCarBench.astro`.
- `src/scripts/`: `chrome/` (`chrome.ts`, `toc-spy.ts`), `home/` (`workbench-hero.ts`, `work-selector.ts`, `business-card-3d.ts`), `workbench/` (`geometry.ts`, `mat.ts`, `props.ts`, `types.ts`), `stm32-sim/` (`types.ts`, `presets.ts`, `audio.ts`, `wasm.ts`, `controller.ts`), and `robot-car-sim/` (`physics.ts`, `renderer.ts`, `controller.ts`).
- `src/content.config.ts` & `src/content/projects/`: Zod schema and MDX datasheets (`stm32-env-monitor.mdx`, `debian-home-server.mdx`, `robot-car.mdx`).
- `src/pages/`: `index.astro`, `projects/` (`index.astro`, `[...slug].astro`), `labs/` (`index.astro`, `stm32-env-monitor.astro`, `robot-car-sim.astro`), `about.astro`, `404.astro`.
- `firmware/stm32-env-monitor/main.c`: Verbatim `COE 241L` C firmware source.
- `crates/stm32-env-sim/` & `src/assets/wasm/stm32_env_sim.wasm`: Zero-dep `no_std` Rust-WASM STM32L476RG behavioral model crate and committed 1-page WASM artifact (`8,773` bytes / `8.6 KB`).
- `cv/omar-hamdan-cv.typ` & `public/omar-hamdan-cv.pdf`: Typst source and deterministically compiled 1-page public CV PDF (IBM Plex extracted from pinned `@fontsource` WOFF1 files + fixed creation timestamp).
- `scripts/context.mjs`: Unified Node 24+ context exporter (`just ctx <sync|diff|bundle>`).
- `tests/unit/robot-car-physics.test.ts` & `tests/e2e/`: Node native unit tests (`node --test`) and modular Playwright + axe browser suite (`helpers.ts`, `routes-a11y.spec.ts`, `home.spec.ts`, `labs.spec.ts`, `seo-privacy.spec.ts`) across all 10 routes (zero disabled axe rules).
- `.agents/`: Auto-loaded rules (`code-and-design.md`, `content-and-truth.md`), shared skills (`verify-and-commit`, `webapp-testing`, `rust-test-writer`), and `mcp_config.json`.

## Stack Invariants

- Astro 7.x static MPA (`output: "static"`), Vite 8/Rolldown, Tailwind CSS v4 via `@tailwindcss/vite` (never `@astrojs/tailwind` or `tailwind.config.*`).
- Native `@view-transition { navigation: auto; }` only; never add `ClientRouter` or Lenis.
- Tailwind v4 `@theme inline` utilities backed by Drafting Bench OKLCH `light-dark()` tokens; zero raw `#hex`/`rgb`/`hsl`, zero `!important`, `color-mix(in oklab, ...)` for warm/cool tints.
- Typography: IBM Plex Sans + IBM Plex Mono via Astro 7 native `fonts` API (`fontProviders.npm({ remote: false })`).
- Native `security.csp`: register any `<script is:inline>` hash via `Astro.csp?.insertScriptHash`; `scriptDirective` allows `'wasm-unsafe-eval'`; math renders as native MathML (`output: "mathml"`, zero KaTeX CSS/fonts).
- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) with `@*` path aliases.
- Biome v2 only (never ESLint or Prettier); `pnpm knip` must exit 0.
- Deterministic CV PDF build: `just pdf` extracts pinned `@fontsource` IBM Plex WOFF1 files into static TTFs and compiles `cv/omar-hamdan-cv.typ` with `--root . --ignore-system-fonts --ignore-embedded-fonts` (reading `/src/data/profile.json`) and a fixed creation timestamp; `just check-pdf` is gated inside `just verify`.
- Cloudflare Workers Static Assets (`wrangler.jsonc`, `assets.directory: "./dist"`, `not_found_handling: "404-page"`), deployed via global `wrangler`.
- Ground truth & privacy rules live in `.agents/rules/content-and-truth.md`: `STM32L476RG` behavioral model (no register-accurate overclaims), phone and LinkedIn omitted everywhere, contact email and GPA strictly in `cv/omar-hamdan-cv.typ` and `public/omar-hamdan-cv.pdf` only (zero email string, `mailto:`, or copy-email UI in `src/`, and scrubbed from repo docs/rules).
- Current live homepage state: `src/pages/index.astro` renders `WorkbenchHero` (with Hero CTAs), `WorkSelector` (compositor-friendly spotlight switch with preview thumbnails), and `BusinessCard3D` (`max-w-[34rem]`, ~1.58:1 ID-1 card paired with the Availability & Spec block) on `BaseLayout` with visible `<Navbar />`. Remaining Phase 5–6 overhaul items are queued in `docs/STATE.md` and not yet implemented.
- Tracked state rule: every coding slice must append or update 2–3 lines in `docs/STATE.md` inside the same feature commit.
- Shell environment: CachyOS Linux with `fish` shell; never emit raw bash heredocs.

## `just` Commands

- `just dev` — Start local Astro dev server.
- `just verify` — Strictly read-only gate: Biome CI, Astro check, Node unit tests, locked Rust tests, WASM freshness check, Knip, `check-pdf` (deterministic CV PDF freshness), and Astro build.
- `just fix` — Apply Biome formatting and safe lint fixes.
- `just test-ui [args]` — Build site and run Playwright + axe UI suite against `astro preview`.
- `just wasm` — Test `crates/stm32-env-sim`, build release WASM, and update `src/assets/wasm/stm32_env_sim.wasm`.
- `just pdf` / `just check-pdf` — Deterministically compile `cv/omar-hamdan-cv.typ` to `public/omar-hamdan-cv.pdf` using pinned `@fontsource` IBM Plex WOFF1 -> TTF extraction and a fixed timestamp (or verify byte equality read-only).
- `just preview` — Build and serve locally via global `wrangler dev`.
- `just ctx <sync|diff|bundle> [args]` — Export repo context (`sync` writes gitignored `portfolio-sync.txt` with Git snapshot, `docs/STATE.md`, `AGENTS.md`, full `.agents/rules/*.md`, `Justfile` recipes, and Playwright route inventory; `diff` and `bundle` export diffs and XML bundles).
- Human-only (never run by agents): `just push`, `just ship`.

## Local Git Rules

- Agents may create local Conventional Commits on feature branches (never directly on `main`) only after `just verify` (and `just test-ui` for UI/CSP changes) passes cleanly.
- Include the 2–3 line `docs/STATE.md` update in the same feature commit for every coding slice.
- Strictly forbidden for agents: `git push`, `git push --force`, `git reset --hard`, `git rebase -i`, `just push`, and `just ship`.

## Shared Repo Skills (`.agents/skills/`)

- `verify-and-commit` — Verification ladder, git scope check, and local-only Conventional Commit gate.
- `webapp-testing` — Playwright + axe UI, theme, accessibility, and CSP testing against `astro preview`.
- `rust-test-writer` — Deterministic `no_std`-friendly Rust unit tests under `crates/`.

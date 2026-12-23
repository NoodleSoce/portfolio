# Portfolio State

Git-owned source of truth for overhaul progress, locked decisions, shipped history, and model routing. Every coding slice updates 2–3 lines here inside its own feature commit.

## Active Phase & Branch Target

- **Active Phase:** Phase 4 — Homepage UX, Hardware Media & Secondary-Route Polish
- **Status:** **Phase 3** complete (**Slice 3D** done); **Slice 4A** is next.
- **Current Branch:** `feat/phase3d-split-e2e-tests` (local-only commit; branch Slice 4A from updated `main` once merged).

## 6-Phase Overhaul Checklist

- [x] **Phase 1 — Truth, CV & Workflow Consolidation**
  - [x] **Slice 1A:** Fixed `Astro` skill group, switched CV to deterministic IBM Plex (`@fontsource` WOFF1 -> TTF) + 1-page compile assert, and gated `just check-pdf` inside `just verify` (`00c33d6`).
  - [x] **Slice 1B:** Created `docs/STATE.md`, reconciled `AGENTS.md`, `.agents/rules/*.md`, and `README.md`, and upgraded `scripts/context.mjs` `just ctx sync`.
- [x] **Phase 2 — Build & Runtime Performance Overhaul**
  - [x] **Slice 2A:** Switched Sätteri KaTeX HAST plugin to native MathML (`output: "mathml"`), extracted HAST plugins to `src/lib/markdown-plugins.mjs`, removed `katexCssUrl` + `math` frontmatter/schema + `Justfile` KaTeX grep guard (`dist/` `2,090,846` -> `960,106` bytes, `-1,130,740` B / `-54.1%`, 61 KaTeX assets dropped; `/projects/stm32-env-monitor/index.html` `171,134` -> `141,655` B, `-29,479` B).
  - [x] **Slice 2B:** `WorkbenchHero` perf — 0-FPS idle rAF settling + visibility/offscreen pause, resize/DPR-cached `computePropLayouts`, pre-baked Gaussian `ShadowSpriteCache` (`13` -> `0` `shadowBlur`/frame), and desktop Canvas engine (`engine.*.js`, `30,499` B) split behind `>= 768px` dynamic `import()` (mobile `WorkbenchHero` entry `28,663` -> `5,377` B, `-23,286` B / `-81.2%`; `2,241` B gzip).
  - [x] **Slice 2C:** Trimmed `<Font preload>` from `4 -> 2` WOFF2s (`76,392 -> 37,236` B, `-39,156` B / `-51.3%`), added on-demand `IBM Plex Sans 400 italic` (`24,356` B, `7` font files total, zero italic preloads), and merged `theme.ts` + `ThemeToggle` + `Navbar` scripts into `src/scripts/chrome.ts` (`2` chunks / `1,603` B -> `1` `BaseLayout` chunk / `1,737` B; `theme.ts` deleted).
- [x] **Phase 3 — Codebase Restructure, Single-Source Data & Test Split**
  - [x] **Slice 3A:** Moved homepage sections into `src/components/home/`, split `src/data/` into `{site,profile,domains,labs,projects}.ts`, organized `src/scripts/` into `{chrome,home,workbench,stm32-sim,robot-car-sim}/`, and deleted 1-line `src/scripts/stm32-sim.ts`.
  - [x] **Slice 3B:** Unified `LABS` (fixed `domain: "controls"` -> `"hardware"`, broke `labs.ts`/`projects.ts` cycle), deduplicated project metadata and `WorkbenchHero` links, removed dead `showOnHome`/`HOME_SECTIONS` and `Stm32EnvBench` `variant="hero"`, unified `.domain-scope` across datasheets/home, and removed leaked `--color-sim-*` from global `@theme inline`.
  - [x] **Slice 3C:** Exported `WorkGraphicId` from `src/data/projects.ts` and extracted `WorkSchematic.astro` (`352` lines) and `WorkIcon.astro` (`106` lines, `--ws-icon-size` custom property) from `WorkSelector.astro` (`1,667` -> `1,175` lines) with zero `:global()` hacks or DOM/behavior changes.
  - [x] **Slice 3D:** Split 2,616-line `tests/ui.spec.ts` into `tests/e2e/{helpers.ts,routes-a11y.spec.ts,home.spec.ts,labs.spec.ts,seo-privacy.spec.ts}` with exact Playwright test-count parity (`59 -> 59`: `43` routes/a11y/MathML, `10` home, `3` labs, `3` SEO/privacy), zero dropped assertions, zero disabled axe rules, and updated `AGENTS.md`, `webapp-testing`, and `README.md` paths.
- [ ] **Phase 4 — Homepage UX, Hardware Media & Secondary-Route Polish**
  - [ ] **Slice 4A:** Keep `<Navbar />` visible at load, add opt-in persisted desktop `Snap: OFF / ON` toggle (default OFF), add Hero CTAs (`Open 1-Page CV ↗`, `Explore Live Labs ↓`), replace `WorkSelector` `grid-template-columns` layout-thrashing transition.
  - [ ] **Slice 4B:** Reusable Astro `<Picture formats={["avif", "webp"]} />` archival figure (`FIG 01 // ...`) + `src/assets/media/` support in datasheets & `WorkSelector`; collapsible verbatim `firmware/stm32-env-monitor/main.c` `?raw` viewer on `/projects/stm32-env-monitor`.
  - [ ] **Slice 4C:** Scale `BusinessCard3D` to `~32–36rem` (~1.58:1) + compact availability/spec block; redesign email-free front face as Credential & Links card and fix back-face copy.
  - [ ] **Slice 4D:** Apply `DOMAIN_ACCENT_TOKENS` to `/projects`, `/labs`, `/labs/stm32-env-monitor`; unify lab `h1` scale/padding; fix `ThemeToggle` sun/moon + `aria-pressed` semantics; add `ProjectPager.astro` to `ArticleLayout.astro`.
  - [ ] **Phase 4 Audit Gate:** Read-only cross-family review (`Claude Opus 5.5` / `Gemini 4 Carbon`) before Phase 5.
- [ ] **Phase 5 — Custom Domain, Public GitHub Mirror, SEO & Edge Hardening**
  - [ ] **Slice 5A:** Harden `public/_headers` (HSTS, `COOP`, `CORP`, `/omar-hamdan-cv.pdf` `Cache-Control`), add `Person` JSON-LD schema, build-time per-route OG cards.
  - [ ] **Slice 5B:** Prune 7 stale branches, attach custom `.dev` domain on Cloudflare Workers, mirror `main` publicly to `github.com/NoodleSoce` with code license + active CI, wire `repoUrl` into `SpecHeader`.
- [ ] **Phase 6 — 90° Workbench Hero Upgrade (Deferred)**
  - [ ] Visual/artistic elevation of the 90° ESD workbench hero once Phases 1–5 ship.

## Locked Decisions Summary

- **Stack:** Astro 7.x static MPA (`output: "static"`), Vite 8/Rolldown, Tailwind CSS v4 via `@tailwindcss/vite`, native `@view-transition { navigation: auto; }` (no `ClientRouter` or Lenis), strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), Biome v2, Knip, zero-dep `no_std` Rust-WASM (`8,773` bytes / `8.6 KB`), Cloudflare Workers Static Assets (`wrangler.jsonc`, global `wrangler`).
- **Visual System:** Style B Industrial Studio — Drafting Bench OKLCH `light-dark()` tokens (`Drafting Paper` light / `Anodized Carbon` dark), split orange accent, rectangular `color-mix(in oklab, ...)`, IBM Plex Sans + IBM Plex Mono (local `@fontsource` fonts).
- **CV & Security:** Deterministic 1-page Typst CV (`just pdf` extracts pinned `@fontsource` WOFF1 -> TTF + fixed creation timestamp; `just check-pdf` runs inside `just verify`). Strict `security.csp` with `'wasm-unsafe-eval'` and SHA-256 pre-paint script hash.
- **Privacy & Contact:** Phone number and LinkedIn omitted everywhere (`cv/`, `src/`, `docs/`, Git). `omarmaherh@tutamail.com` and `GPA: 3.28/4.00` live strictly in `cv/omar-hamdan-cv.typ` / `public/omar-hamdan-cv.pdf` only (zero email string, `mailto:`, or copy-email UI in website HTML).
- **Queued Homepage UX Targets (Phase 4 — not yet implemented):**
  - Visible `<Navbar />` on `/` (currently `hideHeaderAtTop` is active in `src/pages/index.astro`).
  - Opt-in desktop scroll-snap defaulting to OFF (currently `scrollSnap` is active on `/`).
  - Clear Hero CTAs on `WorkbenchHero`.
  - Real hardware media rendered with `<Picture />`.
  - Scaled `~32–36rem` `BusinessCard3D` (currently `max-w-[58rem]`).
- **Git Rules:** Agents commit locally on feature branches only after verification passes. `git push`, `just push`, and `just ship` are strictly human-only.

## Shipped History

| Milestone                | Key Commits                                                                 | Summary                                                                                                                                                                                                                                                                                                         |
| ------------------------ | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline Phases 0–1      | `revamp/phase-0-tooling`, `477adb2`                                         | Static Astro 7 MPA setup, initial project datasheets, Typst CV, and focused STM32 homepage.                                                                                                                                                                                                                     |
| Baseline Phase 2         | `0a73817`, `1f8fb2a`, `99e8f6a`                                             | Projected-3D robot car hairpin simulator; hardened STM32 Rust-WASM FFI, `16 KiB` stack cap, and `Justfile` guards.                                                                                                                                                                                              |
| Baseline Phase 3         | `e665fde`, `4924bcf`, `8206397`, `f4deb9a`                                  | Reduced-motion/audio/a11y hardening, IBM Plex migration, OKLCH split orange accent, `@theme` token sweep, SEO, print CSS, and edge headers.                                                                                                                                                                     |
| Baseline Phases 4–5      | `b90a44e`, `8ac6c76`, `d5f3099`, `990fe30`, `d5155ff`, `1892684`            | Streamlined `Justfile` and KaTeX gating, removed `/notes`, split `stm32-sim`, added CI, simplified copy to plain English, embedded robot car sim, consolidated `.agents`, and updated `README.md`.                                                                                                              |
| Baseline Phase 6 (6A–6C) | `c4a6ede`, `8d8b1aa`, `5863e3d`, `01eb726`, `cef7725`, `a0fb66d`, `9bb72e2` | Added `BusinessCard3D`, Section 2 `WorkSelector`, `ELE 320` title alignment, `WorkbenchHero`, scroll-snap, hidden-at-top header, and moved contact email strictly to CV PDF.                                                                                                                                    |
| Overhaul Phase 1A        | `00c33d6`                                                                   | Moved `Astro` into `Software, Web & Data`, switched CV to deterministic IBM Plex (`@fontsource` WOFF1 -> TTF), and gated `just check-pdf` inside `just verify`.                                                                                                                                                 |
| Overhaul Phase 1B        | `7acb7a7`                                                                   | Added `docs/STATE.md`, reconciled `AGENTS.md`, `.agents/rules/*.md`, and `README.md`, and upgraded `scripts/context.mjs` `sync` output.                                                                                                                                                                         |
| Overhaul Phase 2A        | `a109878`                                                                   | Switched KaTeX to native MathML (`output: "mathml"`), extracted Sätteri HAST plugins to `src/lib/markdown-plugins.mjs`, dropped `katexCssUrl` + 61 KaTeX assets (`-1.13 MB` in `dist/`).                                                                                                                        |
| Overhaul Phase 2B        | `3b42774`                                                                   | Settled `WorkbenchHero` rAF to 0 FPS at idle, cached prop layouts on resize, replaced 13 `shadowBlur`/frame with pre-baked `ShadowSpriteCache`, and split desktop Canvas engine behind `>= 768px` dynamic `import()` (`-23,286` B / `-81.2%` mobile hero JS).                                                   |
| Overhaul Phase 2C        | `d4283d3`                                                                   | Trimmed `<Font preload>` `4 -> 2` WOFF2s (`76,392 -> 37,236` B, `-51.3%`), added on-demand `IBM Plex Sans 400 italic` (`24,356` B, not preloaded), and merged `theme.ts` + `Navbar` + `ThemeToggle` scripts into `src/scripts/chrome.ts` (`1` chunk).                                                           |
| Overhaul Phase 3A        | `e335c4e`                                                                   | Pure structural reorganization: moved homepage components to `src/components/home/`, split `src/data/` into `{site,profile,domains,labs,projects}.ts`, organized `src/scripts/` into `{chrome,home,workbench,stm32-sim,robot-car-sim}/`, and deleted `src/scripts/stm32-sim.ts`.                                |
| Overhaul Phase 3B        | `0b02edb`                                                                   | Single-source `LABS` (fixed `domain: "controls"` -> `"hardware"`, removed `labs.ts`/`projects.ts` cycle), deduplicated project/hero metadata, deleted dead `showOnHome`/`HOME_SECTIONS` and `Stm32EnvBench` `variant="hero"`, unified `.domain-scope`, and removed leaked `--color-sim-*` from `@theme inline`. |
| Overhaul Phase 3C        | `0e6d58f`                                                                   | Exported `WorkGraphicId` from `src/data/projects.ts` and extracted `WorkSchematic.astro` (`352` lines) and `WorkIcon.astro` (`106` lines, `--ws-icon-size`) from `WorkSelector.astro` (`1,667` -> `1,175` lines) with zero DOM, copy, or SVG behavior changes.                                                  |
| Overhaul Phase 3D        | `feat/phase3d-split-e2e-tests` (this commit)                                | Split 2,616-line `tests/ui.spec.ts` into `tests/e2e/{helpers.ts,routes-a11y.spec.ts,home.spec.ts,labs.spec.ts,seo-privacy.spec.ts}` with exact Playwright test parity (`59 -> 59`), zero disabled axe rules, and updated doc/skill references.                                                                  |

## 3-Lane Model Routing & Calibration Notes

- **Lane 1 — Daily Builder:** Antigravity `Gemini Helium XHigh`
  - 10/10 prior 1st-pass verify on Astro/CSS/MDX/UI/CV.
  - Always use a fresh chat per slice to avoid 250K context bloat.
  - Always verify public claims against `.agents/rules/content-and-truth.md`.
- **Lane 2 — Hard Systems & Interactive:** Antigravity `Gemini 4 Neon High`
  - 7/7 prior 1st-pass verify on Rust-WASM FFI, physics, and 3D/Canvas work.
  - Overkill for prose, docs, or token edits.
- **Lane 3 — Cross-Family Milestone Auditor (Read-Only):**
  - `Claude Opus 5.5` (separate Claude gauge): truth, credibility, and taste milestone audits.
  - `Gemini 4 Carbon` (shared Gemini pool): strictly forensic CSP/security, bundle perf, OKLCH contrast, and math audits.
- **Retired:** OpenCode / DeepSeek V4.1 Flash and dual-chat Web Chat state copying are retired. `just ctx sync` exists solely for clean one-shot repo snapshots when needed.

# AGENTS.md — Omar Hamdan Portfolio

## Project Map

- `docs/STATE.md`: Git-owned project state, overhaul checklist, locked decisions, shipped history, and hybrid workflow/model routing (Gemini Desktop Task Mode + Antigravity).
- `src/styles/`: `tokens.css` (Drafting Bench OKLCH `light-dark()` tokens), `global.css` (Tailwind v4 `@theme inline` mappings and base rules), `prose.css` (MDX/datasheet typography, `@scope`, print CSS).
- `src/data/`: `site.ts` (site metadata, nav, public links — zero email), `profile.json` & `profile.ts` (single-source AUS `COE 497` identity/status, coursework, skills, honors shared with `cv/omar-hamdan-cv.typ`), `domains.ts` (domain keys, labels, `DOMAIN_ACCENT_TOKENS`), `labs.ts` (interactive lab catalog), `projects.ts` (canonical `sortProjects()`, shared project status labels, hardware preview images, and `WorkSelector` catalog).
- `src/layouts/`: `BaseLayout.astro` (HTML5 shell, SEO/OG with optional `ogType`/`ogImage`/`ogImageAlt`, `Person` JSON-LD on `/` & `/about`, IBM Plex fonts, CSP hash registration, `<slot name="head" />`), `ArticleLayout.astro` (datasheet chrome, `ogType="article"`, per-project OG card, TOC, `ProjectPager`).
- `src/lib/`: `markdown-plugins.mjs` (Sätteri HAST plugins: build-time KaTeX `output: "mathml"` and table scroll wrapper).
- `src/components/chrome/`: `Navbar.astro`, `Footer.astro`, `ThemeToggle.astro` (plain-language `LIGHT`/`DARK`, `>= 44px` targets, 1px borders).
- `src/components/ui/`: Shared primitives (`Badge.astro`, `ButtonLink.astro`, `CornerMarks.astro`, `PageHeader.astro`).
- `src/components/datasheet/` & `src/components/diagrams/`: `ArchivalFigure.astro`, `FirmwareSourceViewer.astro`, `ProjectCard.astro`, `ProjectPager.astro`, `SpecHeader.astro`, `TableOfContents.astro`, and zero-JS token-driven SVG diagrams (`Stm32SignalChain.astro`, `HomelabTopology.astro`, `RobotCarControlArchitecture.astro`).
- `src/components/home/`: Homepage sections `WorkbenchHero.astro`, `WorkSelector.astro`, `WorkSchematic.astro`, `WorkIcon.astro`, and `BusinessCard3D.astro`.
- `src/components/stm32-sim/`, `src/components/robot-car-sim/` & `src/components/debian-server-sim/`: `Stm32EnvBench.astro`, `RobotCarBench.astro`, and `DebianServerBench.astro`.
- `src/scripts/`: `chrome/` (`chrome.ts`, `toc-spy.ts`), `home/` (`workbench-hero.ts`, `work-selector.ts`, `business-card-3d.ts`), `workbench/` (`engine.ts`, `geometry.ts`, `mat.ts`, `props.ts`, `types.ts`), `stm32-sim/` (`types.ts`, `presets.ts`, `audio.ts`, `wasm.ts`, `controller.ts`), `robot-car-sim/` (`physics.ts`, `renderer.ts`, `controller.ts`), and `debian-server-sim/` (`topology.ts`, `model.ts`, `controller.ts`).
- `src/content.config.ts` & `src/content/projects/`: Zod schema (with optional `order` and `repoUrl`) and MDX datasheets (`stm32-env-monitor.mdx`, `robot-car.mdx`, `debian-home-server.mdx`).
- `src/pages/`: `index.astro`, `projects/` (`index.astro`, `[...slug].astro`), `labs/` (`index.astro`, `stm32-env-monitor.astro`, `robot-car-sim.astro`, `debian-home-server.astro`), `about.astro`, `404.astro`.
- `src/assets/media/` & `public/media/`: Hardware photos/video posters (served via `<Picture formats={["avif", "webp"]} />` with lossless PNG fallbacks) and static video clips (`robot-car-run.{mp4,webm}`).
- `firmware/stm32-env-monitor/main.c` (`@firmware/*` alias): Verbatim `COE 241L` C firmware source.
- `crates/stm32-env-sim/` & `src/assets/wasm/stm32_env_sim.wasm`: Zero-dep `no_std` Rust-WASM STM32L476RG behavioral model crate and committed 1-page WASM artifact (`8,773` bytes / `8.6 KB`).
- `cv/omar-hamdan-cv.typ` & `public/omar-hamdan-cv.pdf`: Typst source (reading `src/data/profile.json`) and deterministically compiled 1-page public CV PDF (IBM Plex extracted from pinned `@fontsource` WOFF1 files + fixed creation timestamp).
- `scripts/context.mjs`, `scripts/check-privacy.mjs`, `scripts/check-typst.mjs`, `scripts/og.mjs`, `scripts/og-card.typ`, `scripts/snap.mjs` & `public/og-image.png`, `public/og/`: Optional fallback context exporter (`just ctx <sync|diff|bundle>`), read-only privacy scanner (`just check-privacy`), pinned-font Typst checker (`pnpm run cv:check`), deterministic `1200×630` OG PNG generator (`just og` / `just check-og`), and Playwright screenshot capture (`just snap`, writing `.tmp/screenshots/`).
- `tests/unit/robot-car-physics.test.ts` & `tests/e2e/`: Node native unit tests (`node --test`) and modular Playwright + axe browser suite (`helpers.ts` with `DESKTOP_FIT_VIEWPORTS`/`expectFitsDesktopViewport`, `routes-a11y.spec.ts`, `home.spec.ts`, `labs.spec.ts`, `seo-privacy.spec.ts`) across all 11 routes (zero disabled axe rules).
- `.agents/` & `.antigravityignore`: Auto-loaded rules (`code-and-design.md`, `content-and-truth.md`, `simulators.md`, `e2e-tests.md`), shared skills (`portfolio-voice`, `verify-and-commit`, `webapp-testing`, `rust-test-writer`), lifecycle hooks (`hooks.json`, `hooks/{session-start,guardrails,git-cwd-guard,edit-churn-guard,post-edit-check,command-retry-guard,stop-diff-guard}.mjs`), `mcp_config.json`, and root `.antigravityignore`.

## Stack Invariants

- Astro 7.x static MPA (`output: "static"`), Vite 8/Rolldown, Tailwind CSS v4 via `@tailwindcss/vite` (never `@astrojs/tailwind` or `tailwind.config.*`).
- Native `@view-transition { navigation: auto; }` only; never add `ClientRouter` or Lenis.
- Tailwind v4 `@theme inline` utilities backed by Drafting Bench OKLCH `light-dark()` tokens; zero raw `#hex`/`rgb`/`hsl`, zero `!important`, `color-mix(in oklab, ...)` for warm/cool tints.
- Typography: IBM Plex Sans + IBM Plex Mono via Astro 7 native `fonts` API (`fontProviders.npm({ remote: false })`).
- Native `security.csp`: register any `<script is:inline>` hash via `Astro.csp?.insertScriptHash`; `scriptDirective` allows `'wasm-unsafe-eval'`; math renders as native MathML (`output: "mathml"`, zero KaTeX CSS/fonts).
- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) with `@components/*`, `@layouts/*`, `@scripts/*`, `@styles/*`, `@data/*`, `@assets/*`, and `@firmware/*` path aliases.
- Biome v2 only (never ESLint or Prettier); `pnpm knip` must exit 0.
- Deterministic Typst builds: `just pdf` compiles `cv/omar-hamdan-cv.typ` (reading `/src/data/profile.json`, fixed creation timestamp) and `just og` renders per-route `1200×630` OG PNG cards (`public/og-image.png`, `public/og/**/*.png`) using pinned `@fontsource` IBM Plex WOFF1 -> TTF extraction with `--root . --ignore-system-fonts --ignore-embedded-fonts`; both `just check-pdf` and `just check-og` are gated inside `just verify`.
- Cloudflare Workers Static Assets (`wrangler.jsonc`, `assets.directory: "./dist"`, `not_found_handling: "404-page"`, hardened `public/_headers`), deployed via global `wrangler`. Codeberg (`origin`) mirrors to GitHub (`github.com/NoodleSoce/portfolio`).
- Ground truth & privacy rules live in `.agents/rules/content-and-truth.md`: `STM32L476RG` behavioral model (no register-accurate overclaims), phone and LinkedIn omitted everywhere, contact email and GPA strictly in `cv/omar-hamdan-cv.typ` and `public/omar-hamdan-cv.pdf` only (zero email string, `mailto:`, or copy-email UI in `src/`, and scrubbed from repo docs/rules).
- Current live homepage state: `src/pages/index.astro` renders `WorkbenchHero` (3 live-lab props: `Robot Car Sim`, `STM32 Env Lab`, `Debian Server Lab` + `CV & About`, center-slide prop choreography, lab-first CTAs, bfcache-safe Canvas restoration, and `Scroll to Projects`), `WorkSelector` (1-viewport desktop spotlight for the 3 engineering projects in canonical order `stm32-env-monitor` → `robot-car` → `debian-home-server` with `Pills`/`Grid` toggle, eager hardware `<Picture>` thumbnails, and `.schematic-matte` framing), and `BusinessCard3D` (`max-w-[34rem]`, ~1.58:1 ID-1 card paired with the balanced `Availability & Quick Specs` card, no `Site ↗` self-link) on `BaseLayout` with visible `<Navbar />`, plain-language `LIGHT`/`DARK` `ThemeToggle`, `Person` JSON-LD, and per-route OG cards. Phases 1–5A, Phase 7, and Phase 8 (Slices 8A–8F) are complete and Phase 6 is cancelled; custom-domain swap and post-install Debian server measurements remain queued in `docs/STATE.md`.
- Tracked state rule: every coding slice must append or update 2–3 lines in `docs/STATE.md` inside the same feature commit.
- Shell environment: CachyOS Linux with `fish` shell; never emit raw bash heredocs.

## `just` Commands

- `just dev` — Start local Astro dev server.
- `just verify-fast` — Fast mid-slice check (Biome + Astro typecheck); reserve `just verify` for closeout.
- `just verify` — Strictly read-only gate: Biome CI, Astro check, Node unit tests, locked Rust tests, WASM freshness check, Knip, `check-privacy` (non-CV PII guard), `check-pdf` (deterministic CV PDF freshness), `check-og` (deterministic per-route OG PNG freshness), and Astro build.
- `just fix` — Apply Biome formatting and safe lint fixes.
- `just test-ui [args]` — Build site and run Playwright + axe UI suite against `astro preview`.
- `just snap [args]` — Capture Light + Dark Playwright screenshots of built `dist/` routes into gitignored `.tmp/screenshots/` (`--compact` for `1280×800`, `--full-page` optional).
- `just wasm` — Test `crates/stm32-env-sim`, build release WASM, and update `src/assets/wasm/stm32_env_sim.wasm`.
- `just pdf` / `just check-pdf` — Deterministically compile `cv/omar-hamdan-cv.typ` to `public/omar-hamdan-cv.pdf` using pinned `@fontsource` IBM Plex WOFF1 -> TTF extraction and a fixed timestamp (or verify byte equality read-only).
- `just og` / `just check-og` — Deterministically render all `1200×630` per-route OG PNG cards (`public/og-image.png`, `public/og/**/*.png`) via Typst + pinned IBM Plex fonts (or verify byte equality read-only).
- `just preview` — Build and serve locally via global `wrangler dev`.
- `just ctx <sync|diff|bundle> [args]` — Optional fallback context exporter for unmounted web/mobile chat or external read-only audits (`sync` writes gitignored `portfolio-sync.txt`; `diff` and `bundle` export diffs and XML bundles; Gemini Desktop Task Mode reads the repo directly).
- Human-only (never run by agents): `just push`, `just ship`.

## Multi-Agent Workflow & Local Git Rules

- **Co-Operators & Single Source of Truth:** This repository is worked on locally by **Gemini Desktop App (Task Mode)** (architect, file-verified slice planner, live diff reviewer, and direct light-edit operator for docs/state/small 1–3 file slices) and **Antigravity** (multi-file UI/E2E builder, Rust-WASM/physics/Canvas engineer, and cross-family auditor). Both share `AGENTS.md`, `docs/STATE.md`, `.agents/rules/*.md`, and `.agents/skills/*` as the single source of truth.
- **Single-Writer Lock & Pre-Flight Check:** Never run Gemini Desktop Task Mode edits and Antigravity edits concurrently. Before making any edit, check `git branch --show-current` and `git status --short`: never edit or commit directly on `main`, and if unexpected dirty or untracked files exist (e.g., from the other local agent or Omar), stop and confirm before modifying or staging them.
- **Verification & Same-Commit State Sync:** Local Conventional Commits are allowed on feature branches only after `just verify` (and `just test-ui` for UI/CSP, `just wasm` for Rust, `just pdf` for CV, `just og` for OG metadata) passes cleanly after the final edit. Include the 2–3 line `docs/STATE.md` update in the same feature commit.
- **Fast Mid-Slice Checks & Retry Cap:** Use `just verify-fast` mid-slice, reserve `just verify` for closeout, and cap `gh`/`ssh`/`curl` retries at 1.
- **Stream & Quota Discipline:** Keep individual file edits chunked (`<= 100` lines per edit call) to avoid 60-second stream cutoffs and retries, prefer quiet flags (`-q`) or `| tail -n 60` on verbose commands, and default Antigravity lanes to `High` effort (`Neon High` / `Helium High`) instead of `Extra`/`XHigh`.
- **Batch Edits:** Plan and combine multi-hunk changes per file into a single edit call instead of sequential micro-patches (enforced by the `PostToolUse` churn guard at 3+ edits per session).
- **Single Closeout Doc Sync:** Update `docs/STATE.md` and `README.md` once at slice closeout rather than rewriting docs mid-slice.
- **Resilient Test Locators:** Prefer `data-testid` (`testIdAttribute: "data-testid"`) and ARIA role/label locators in `tests/` over brittle CSS class or structure chains.
- **No Empty Catch or Stubs in `src/`:** Never leave empty `catch {}` blocks or `TODO`/`FIXME` stubs in `src/` (enforced by Biome `noEmptyBlockStatements` and the `Stop` diff guard).
- **Clean Handoff Summary:** Stop immediately after committing and report the branch name, commit hash, `git diff --stat`, and exact verification results so Gemini Desktop Task Mode can run a live `review diff` directly on the repo.
- **Strictly Forbidden (Human-Only across ALL agents — also enforced via `.agents/hooks.json`):** Committing directly to `main`, `git push`, `git push --force`, `git reset --hard`, `git checkout -- .`, `git clean -fd`, `git rebase -i`, `git add -f` on ignored/excluded files (including local-only `docs/opus-audit-notes.md`), `just push`, `just ship`, and `wrangler deploy`.

## Shared Repo Skills (`.agents/skills/`)

- `portfolio-voice` — Calibrated plain-English engineering voice, 2-layer recruiter/datasheet structure, zero-fabrication lock, and anti-AI prose rules for MDX/UI copy.
- `verify-and-commit` — Verification ladder, git scope check, and local-only Conventional Commit gate.
- `webapp-testing` — Playwright + axe UI, theme, accessibility, and CSP testing against `astro preview`.
- `rust-test-writer` — Deterministic `no_std`-friendly Rust unit tests under `crates/`.

# AGENTS.md — Omar Hamdan Portfolio

## Project Map

- `docs/STATUS.md` & `CHANGELOG.md`: Git-owned operational status, queued tasks, locked decisions, 5-role agent routing (`docs/STATUS.md`), and shipped release history (`CHANGELOG.md`).
- `src/styles/`: `tokens.css` (Drafting Bench OKLCH `light-dark()` tokens), `global.css` (Tailwind v4 `@theme inline` mappings and base rules), `prose.css` (MDX/datasheet typography, `@scope`, print CSS).
- `src/data/`: `site.ts` (site metadata, nav, public links — zero email), `profile.json` & `profile.ts` (single-source AUS `COE 497` identity/status, coursework, skills, honors shared with `cv/omar-hamdan-cv.typ`), `domains.ts` (domain keys, labels, `DOMAIN_ACCENT_TOKENS`), `labs.ts` (interactive lab catalog), `projects.ts` (canonical `sortProjects()`, shared project status labels, hardware preview images, and `WorkSelector` catalog).
- `src/layouts/`: `BaseLayout.astro` (HTML5 shell, SEO/OG with optional `ogType`/`ogImage`/`ogImageAlt`, `Person` JSON-LD on `/` & `/about`, IBM Plex fonts, CSP hash registration, `<slot name="head" />`), `ArticleLayout.astro` (datasheet chrome, `ogType="article"`, per-project OG card, TOC, `ProjectPager`).
- `src/lib/`: `markdown-plugins.mjs` (Sätteri HAST plugins: build-time KaTeX `output: "mathml"` and table scroll wrapper).
- `src/components/chrome/`: `Navbar.astro`, `Footer.astro`, `ThemeToggle.astro` (plain-language `LIGHT`/`DARK`, `>= 44px` targets, 1px borders).
- `src/components/ui/`: Shared primitives (`Badge.astro`, `ButtonLink.astro`, `CornerMarks.astro`, `LabHeader.astro`, `PageHeader.astro`).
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
- Current live homepage & labs state: `src/pages/index.astro` renders `WorkbenchHero` (3 live-lab props + `CV & About`, center-slide prop choreography, lab-first CTAs, bfcache-safe Canvas restoration), `WorkSelector` (1-viewport desktop spotlight for the 3 engineering projects in canonical order `stm32-env-monitor` → `robot-car` → `debian-home-server` with `Pills`/`Grid` toggle, eager `<Picture>` thumbnails, and `.schematic-matte` framing), and `BusinessCard3D` (`max-w-[34rem]`, ~1.58:1 ID-1 card paired with `Availability & Quick Specs`) on `BaseLayout` with visible `<Navbar />`, `LIGHT`/`DARK` `ThemeToggle`, `Person` JSON-LD, and per-route OG cards. All three `/labs/*` routes use flush `LabHeader.astro` and fit 1 desktop screen (`1440×900` and `1280×800`). Active queued tasks live in `docs/STATUS.md`.
- Tracked status rule: every coding task must update 2–3 lines in `docs/STATUS.md` (and append to `CHANGELOG.md`) inside the same feature commit.
- Shell environment: CachyOS Linux with `fish` shell; never emit raw bash heredocs.

## `just` Commands

- `just dev` — Start local Astro dev server.
- `just verify-fast` — Fast mid-task check (Biome + Astro typecheck); reserve `just verify` for closeout.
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

- **Co-Operators & Single Source of Truth:** This repository is worked on across **Gemini Desktop App (Task Mode)** (Tech Lead: `status`, `spec`, `review`, and small 1–3 file doc/config/copy tasks) and **T3 Code** driving **OpenCode** (Fast Worker: `Muse Ember 1.1` / `DeepSeek V4.1 Flash 1214`) and **Antigravity** (Builder, Systems & Craft, and Read-Only Release Auditor). All agents share `AGENTS.md`, `docs/STATUS.md`, `CHANGELOG.md`, `.agents/rules/*.md`, and `.agents/skills/*`.
- **Worktree Isolation & Pre-Flight Check:** Never run concurrent edits inside the same working directory or branch (use separate git worktrees in T3 Code for parallel tasks). Before editing, check `git branch --show-current` and `git status --short`: never edit or commit directly on `main`, and if unexpected dirty or untracked files exist, stop and confirm before modifying or staging them.
- **Verification & Same-Commit Status Sync:** Local Conventional Commits are allowed on feature branches (`feat/*`, `fix/*`, `refactor/*`, `perf/*`, `chore/*`, `docs/*`) only after `just verify` (and `just test-ui` for UI/CSP, `just wasm` for Rust, `just pdf` for CV, `just og` for OG metadata) passes cleanly after the final edit. Update `docs/STATUS.md` and `CHANGELOG.md` in the same commit.
- **Fast Mid-Task Checks & Retry Cap:** Use `just verify-fast` mid-task, reserve `just verify` for closeout, and cap `gh`/`ssh`/`curl` retries at 1.
- **Stream & Quota Discipline:** Keep individual file edits chunked (`<= 100` lines per edit call), prefer quiet flags (`-q`) or `| tail -n 60` on verbose commands, and default Antigravity roles to `High` effort (`Neon High` / `Helium High`).
- **Batch Edits:** Combine multi-hunk changes per file into a single edit call instead of sequential micro-patches (enforced by the `PostToolUse` churn guard in Antigravity at 3+ edits per session).
- **Single Closeout Doc Sync:** Update `docs/STATUS.md`, `CHANGELOG.md`, and `README.md` once at task closeout rather than rewriting docs mid-task.
- **Resilient Test Locators:** Prefer `data-testid` (`testIdAttribute: "data-testid"`) and ARIA role/label locators in `tests/` over brittle CSS class or structure chains.
- **No Empty Catch or Stubs in `src/`:** Never leave empty `catch {}` blocks or `TODO`/`FIXME` stubs in `src/` (enforced by Biome `noEmptyBlockStatements` and the `Stop` diff guard).
- **Clean Handoff Summary:** Stop immediately after committing and report the branch name, commit hash, `git diff --stat`, and exact verification results for live `review` in Gemini Desktop Task Mode or T3 Code.
- **Strictly Forbidden (Human-Only across ALL agents — also enforced via `.agents/hooks.json` in Antigravity):** Committing directly to `main`, `git push`, `git push --force`, `git reset --hard`, `git checkout -- .`, `git clean -fd`, `git rebase -i`, `git add -f` on ignored/excluded files (including local-only `docs/opus-audit-notes.md`), `just push`, `just ship`, and `wrangler deploy`.

## Shared Repo Skills (`.agents/skills/`)

- `portfolio-voice` — Calibrated plain-English engineering voice, 2-layer recruiter/datasheet structure, zero-fabrication lock, and anti-AI prose rules for MDX/UI copy.
- `verify-and-commit` — Verification ladder, git scope check, and local-only Conventional Commit gate.
- `webapp-testing` — Playwright + axe UI, theme, accessibility, and CSP testing against `astro preview`.
- `rust-test-writer` — Deterministic `no_std`-friendly Rust unit tests under `crates/`.

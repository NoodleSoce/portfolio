# Portfolio Status

Git-owned operational status, queued tasks, locked decisions, and agent role routing. Update 2–3 lines here (and append to `CHANGELOG.md`) in the same feature commit for every task.

## Active Release & Branch

- **Active Release:** `v1.1` — Launch Readiness & Lab Polish
- **Status:** Core portfolio, 3 interactive labs (STM32 Rust-WASM, Robot Car 240 Hz sim, Debian Server architecture bench), lab cockpit polish (`3e3dabd`), CI/hooks (`c641386`), and Codeberg (`origin`) → GitHub (`github.com/NoodleSoce/portfolio`) mirror are live on `main`.
- **Current Branch:** `fix/stm32-lcd-display` (branched off `main` at `2a89dd4`).

## Queued Tasks

- [x] **STM32 LCD Faceplate Polish (`fix/stm32-lcd-display`):** Fixed `.lcd-row`/`.lcd-cell` spacing and harsh per-cell boxes on `Stm32EnvBench.astro` (explicit compact cell height, ghost matrix cells, recessed backlit bezel) so the 16×2 LM016L reads as a unified LCD panel in Light and Dark.
- [ ] **Pre-Release Audit (Read-Only):** Run cross-family audit via `Claude Opus 5.5` (truth, credibility, UI taste) and/or `Gemini 4 Carbon` (forensic CSP/security, bundle perf, OKLCH contrast, math).
- [ ] **Custom-Domain Cutover:** Attach custom domain on Cloudflare Workers, update `astro.config.mjs`, `src/data/site.ts`, `public/robots.txt`, and `cv/omar-hamdan-cv.typ`, regenerate CV + OG assets (`just pdf && just og`), and optionally enable HSTS `preload`.
- [ ] **Post-Install Debian Home Server Telemetry:** Replace `TBD` live power, memory, battery-care, and restore measurements in `src/content/projects/debian-home-server.mdx` once the EliteBook install finishes.

## Locked Decisions

- **Stack:** Astro 7.x static MPA (`output: "static"`), Vite 8/Rolldown, Tailwind CSS v4 (`@tailwindcss/vite`), native `@view-transition { navigation: auto; }` (zero `ClientRouter`/Lenis), strict TypeScript, Biome v2, Knip, zero-dep `no_std` Rust-WASM (`8,773` B / `8.6 KB`), Cloudflare Workers Static Assets (`wrangler.jsonc`, global `wrangler`).
- **Visual System:** Industrial Studio — Drafting Bench OKLCH `light-dark()` tokens (`Drafting Paper` light / `Anodized Carbon` dark), split orange accent, `color-mix(in oklab, ...)`, local `@fontsource` IBM Plex Sans + IBM Plex Mono.
- **CV, OG & Security:** Deterministic 1-page Typst CV (`just pdf`) and `1200×630` per-route OG PNGs (`just og`) using pinned `@fontsource` WOFF1 -> TTF extraction (`just check-pdf` and `just check-og` gated in `just verify`). Strict `security.csp` (`'wasm-unsafe-eval'` + SHA-256 pre-paint hash) and hardened `public/_headers`.
- **Privacy & Contact:** Phone number and LinkedIn omitted everywhere (`cv/`, `src/`, `docs/`, Git). Contact email and GPA live strictly inside `cv/omar-hamdan-cv.typ` and `public/omar-hamdan-cv.pdf` only (enforced by `just check-privacy` and Playwright).
- **Git Guardrails (All Agents):** Feature branches only (Conventional Branch names: `feat/*`, `fix/*`, `refactor/*`, `perf/*`, `chore/*`, `docs/*`), isolated worktrees when running parallel agents in T3 Code, local Conventional Commits only after verification passes. `main` merges/commits, `git push`, `just push`, and `just ship` are strictly human-only.

## Role Routing (Gemini Desktop Task Mode + T3 Code)

| Role                | Environment & Model                                                 | Scope                                                                                                                      |
| ------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Tech Lead**       | Gemini Desktop Task Mode (`Neon High`)                              | `status`, `spec`, `review`, orchestration, and small 1–3 file doc/config/copy tasks                                        |
| **Fast Worker**     | OpenCode in T3 Code (`Muse Ember 1.1` / `DeepSeek V4.1 Flash 1214`) | Scoped implementation: `Ember 1.1` for fast 1–2 file fixes/docs; `DeepSeek 1214` for multi-file refactors & unit/E2E tests |
| **Builder**         | Antigravity in T3 Code (`Gemini Helium High`)                       | Multi-file Astro/CSS/UI features, component refactors, and responsive polish                                               |
| **Systems & Craft** | Antigravity in T3 Code (`Gemini 4 Neon High`)                       | Rust `no_std` WASM FFI, 240 Hz physics, Canvas 2D/3D, OKLCH visual craft, complex CSP                                      |
| **Release Auditor** | Antigravity — Read-Only (`Claude Opus 5.5` / `Gemini 4 Carbon`)     | `Opus 5.5`: truth, credibility, UI taste · `Carbon`: forensic CSP/security, perf, contrast math                            |

# Portfolio State

Git-owned source of truth for overhaul progress, locked decisions, shipped history, and model routing. Every coding slice updates 2–3 lines here inside its own feature commit.

## Active Phase & Branch Target

- **Active Phase:** Phase 1 — Truth, CV & Workflow Consolidation
- **Status:** **Slice 1A** and **Slice 1B** complete; **Slice 2A** is next.
- **Current Branch:** `feat/phase1b-truth-workflow` (local-only commit; branch Slice 2A from updated `main` once merged).

## 6-Phase Overhaul Checklist

- [x] **Phase 1 — Truth, CV & Workflow Consolidation**
  - [x] **Slice 1A:** Fixed `Astro` skill group, switched CV to deterministic IBM Plex (`@fontsource` WOFF1 -> TTF), and gated `just check-pdf` inside `just verify` (`00c33d6`).
  - [x] **Slice 1B:** Created `docs/STATE.md`, reconciled `AGENTS.md`, `.agents/rules/*.md`, and `README.md`, and upgraded `just ctx sync` (`scripts/context.mjs`).
- [ ] **Phase 2 — Content Truth, Voice & Media Prep**
  - [ ] **Slice 2A:** Next up.
  - [ ] **Slice 2B:** Pending.
  - [ ] **Slice 2C:** Pending.
- [ ] **Phase 3 — Architecture, Test Split & Hardening**
  - [ ] **Slice 3A:** Pending (includes splitting `tests/ui.spec.ts` toward `tests/e2e/*.spec.ts`).
  - [ ] **Slice 3B:** Pending.
  - [ ] **Slice 3C:** Pending.
  - [ ] **Slice 3D:** Pending.
- [ ] **Phase 4 — Homepage UX, Nav, Snap & Business Card Polish**
  - [ ] **Slice 4A:** Pending.
  - [ ] **Slice 4B:** Pending.
  - [ ] **Slice 4C:** Pending.
  - [ ] **Slice 4D:** Pending.
  - [ ] **Phase 4 Audit Gate:** Read-only cross-family review before Phase 5.
- [ ] **Phase 5 — Final Verification, Polish & Release Prep**
  - [ ] **Slice 5A:** Pending.
  - [ ] **Slice 5B:** Pending.
- [ ] **Phase 6 — Workbench Hero Upgrade (Deferred)**
  - [ ] Optional future upgrade; keep deferred until Phases 1–5 ship.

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

| Milestone                | Key Commits                                                                 | Summary                                                                                                                                                                                            |
| ------------------------ | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline Phases 0–1      | `revamp/phase-0-tooling`, `477adb2`                                         | Static Astro 7 MPA setup, initial project datasheets, Typst CV, and focused STM32 homepage.                                                                                                        |
| Baseline Phase 2         | `0a73817`, `1f8fb2a`, `99e8f6a`                                             | Projected-3D robot car hairpin simulator; hardened STM32 Rust-WASM FFI, `16 KiB` stack cap, and `Justfile` guards.                                                                                 |
| Baseline Phase 3         | `e665fde`, `4924bcf`, `8206397`, `f4deb9a`                                  | Reduced-motion/audio/a11y hardening, IBM Plex migration, OKLCH split orange accent, `@theme` token sweep, SEO, print CSS, and edge headers.                                                        |
| Baseline Phases 4–5      | `b90a44e`, `8ac6c76`, `d5f3099`, `990fe30`, `d5155ff`, `1892684`            | Streamlined `Justfile` and KaTeX gating, removed `/notes`, split `stm32-sim`, added CI, simplified copy to plain English, embedded robot car sim, consolidated `.agents`, and updated `README.md`. |
| Baseline Phase 6 (6A–6C) | `c4a6ede`, `8d8b1aa`, `5863e3d`, `01eb726`, `cef7725`, `a0fb66d`, `9bb72e2` | Added `BusinessCard3D`, Section 2 `WorkSelector`, `ELE 320` title alignment, `WorkbenchHero`, scroll-snap, hidden-at-top header, and moved contact email strictly to CV PDF.                       |
| Overhaul Phase 1A        | `00c33d6`                                                                   | Moved `Astro` into `Software, Web & Data`, switched CV to deterministic IBM Plex (`@fontsource` WOFF1 -> TTF), and gated `just check-pdf` inside `just verify`.                                    |
| Overhaul Phase 1B        | `feat/phase1b-truth-workflow` (this commit)                                 | Added `docs/STATE.md`, reconciled `AGENTS.md`, `.agents/rules/*.md`, and `README.md`, and upgraded `scripts/context.mjs` `sync` output.                                                            |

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

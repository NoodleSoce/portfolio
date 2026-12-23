# Omar Hamdan — Computer Engineering Portfolio

Source code for my personal portfolio and engineering lab site, built to stay fast, readable, and easy to verify. It pairs technical project writeups with two interactive browser simulators—an STM32L476RG behavioral model written in `no_std` Rust-WASM and a projected-3D robot car hairpin simulator written in TypeScript.

**[Live Site](https://portfolio.omarmaherh.workers.dev)** · **[One-Page CV (PDF)](https://portfolio.omarmaherh.workers.dev/omar-hamdan-cv.pdf)** · **[GitHub](https://github.com/NoodleSoce)**

---

## What's Inside

- **Project writeups** formatted like compact engineering datasheets (problem, constraints, tradeoffs, failure modes, measurements, and what I would change next):
  - **STM32 Indoor Environmental Monitoring Unit (`COE 241L`)** — Bare-metal C firmware targeting `STM32L476RG` (`RCC->AHB2ENR |= 5UL`, simulated in Proteus on `STM32F401VE` via `proteus_l476_compat.h`), reading temperature, light, and humidity sensors on 12-bit `ADC1` to drive an `LM016L` 16×2 LCD, LEDs, and a transistor-switched piezo buzzer. Verbatim source lives in [`firmware/stm32-env-monitor/main.c`](firmware/stm32-env-monitor/main.c).
  - **Self-Hosted Debian Home Server _(in progress)_** — Headless Debian 13.8 target on a spare HP EliteBook (`i5-8265U`, `16 GB` DDR4, `512 GB` LUKS SSD) combining native `systemd` core services (`NetBird`/`Tailscale`, `AdGuard Home`, `Caddy`, `Beszel Agent`, `journald`, `restic`) with rootless Podman Quadlets (`Authelia`, `Forgejo`, `Beszel`, `Uptime Kuma`, `ntfy`). Unmeasured live telemetry stays marked `TBD` until post-install.
  - **3D-Printed Autonomous Robot Car (`NGN 110`, Fall 2024)** — Led a 5-person team to 2nd overall out of 700+ students in the AUS EcoVelocity Challenge using open-loop timed steering on an Arduino/brushless build (`~4.5–5.5 s` stopwatch/video estimate; official time unpublished), followed by a proposed Rev 2 closed-loop redesign modeled in the browser.
- **Interactive labs** that run completely client-side with zero backend:
  - `/labs/stm32-env-monitor` — Hand-ported `no_std` Rust-WASM behavioral model reproducing the `30.0% RH` 12-bit quantization edge and comparing `Delay(500)` loop lag against a simulated `16 ms` polling mode. (It models behavior and thresholds, not cycle-accurate STM32 hardware registers.)
  - `/labs/robot-car-sim` — 240 Hz planar bicycle/tire-friction simulation pitting the timed open-loop run against a proposed 100 Hz Rev 2 closed-loop controller (speed PI, gyro yaw-hold, optional IR edge centering) on the `13.14 m` U-hairpin track, with a top-down orthographic fallback for `prefers-reduced-motion`.
- **Reproducible 1-page CV** compiled deterministically from [`cv/omar-hamdan-cv.typ`](cv/omar-hamdan-cv.typ) to [`public/omar-hamdan-cv.pdf`](public/omar-hamdan-cv.pdf) using IBM Plex unpacked from pinned `@fontsource` packages and a fixed creation timestamp.

---

## Tech Stack & Why

Most student portfolios ship megabytes of client JavaScript for a handful of static pages. This repo takes the opposite approach: static HTML first, small targeted scripts only where interactivity earns its keep, and strict automated checks so edits stay reliable.

| Layer                    | Choice                                                                 | Why this choice                                                                                                                                                                                                                                                         |
| ------------------------ | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Framework & Build**    | [Astro 7](https://astro.build) (`output: "static"`), Vite 8 / Rolldown | Ships zero JS by default on content pages and handles native `@view-transition` navigation without a client-side router like `ClientRouter` or Lenis.                                                                                                                   |
| **Styling & Tokens**     | Tailwind CSS v4 (`@tailwindcss/vite`), OKLCH `light-dark()`            | Dual-mode "Drafting Paper" (light) and "Anodized Carbon" (dark) themes with no runtime theme JS beyond one tiny pre-paint script. Rectangular `color-mix(in oklab, ...)` prevents muddy hue drift when tinting warm neutrals.                                           |
| **Markdown & Math**      | Sätteri MDX, build-time KaTeX, Shiki (`css-variables`)                 | Renders equations at build time (zero client math runtime) and gates `katex.min.css` on `math: true` frontmatter so non-math project pages never load ~1.2 MB of equation fonts.                                                                                        |
| **Typography**           | IBM Plex Sans & IBM Plex Mono (local npm fonts)                        | Loaded via Astro 7's native `fonts` API (`fontProviders.npm({ remote: false })`)—self-hosted WOFF2 subsets with zero third-party requests.                                                                                                                              |
| **Embedded Simulator**   | Zero-dep `no_std` Rust → WebAssembly (`wasm32-unknown-unknown`)        | Compiles straight with `rustc`/`cargo` (no `wasm-pack` or `wasm-bindgen` glue) to an `8.6 KB` single-page WASM module with a `16 KiB` stack and a fixed 108-byte `#[repr(C)]` memory snapshot.                                                                          |
| **Robotics Simulator**   | Strict TypeScript + Canvas 2D pinhole-3D projection                    | Pure TS keeps physics deterministic and fast to test in Node while avoiding a heavy WebGL runtime for a focused 2D-track simulation.                                                                                                                                    |
| **Security & Headers**   | Astro `security.csp` + `public/_headers`                               | Strict CSP allowing `'wasm-unsafe-eval'` and only the SHA-256 hash of the pre-paint theme script (no `'unsafe-inline'` scripts), paired with `frame-ancestors 'none'` and immutable 1-year `/_astro/*` caching.                                                         |
| **Code Quality & Tests** | Biome v2, Knip, `node --test`, Playwright + `@axe-core/playwright`     | Biome replaces ESLint + Prettier in one fast binary. Knip catches orphaned files and exports. Pure physics math runs in ~150 ms via Node's native test runner; Playwright checks rendered routes, CSP violations, themes, and WCAG 2.1 AA with zero disabled axe rules. |
| **CV & Tasks**           | Typst, `just`                                                          | `typst` compiles with pinned `@fontsource` IBM Plex fonts (WOFF1→TTF) and a fixed creation timestamp so PDF output stays byte-for-byte deterministic; `just` unifies Node, Cargo, Typst, Playwright, and Wrangler.                                                      |
| **Hosting**              | Cloudflare Workers Static Assets (`wrangler.jsonc`)                    | Serves `dist/` globally with `404-page` handling and trailing-slash normalization; `wrangler` is installed globally rather than adding ~276 MB to `node_modules` and CI.                                                                                                |

---

## Notable Engineering Details

- **Strict TypeScript:** `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes` enabled across app code and simulator modules, with `@*` path aliases.
- **Rust-WASM safety contract:** `crates/stm32-env-sim` validates its 108-byte `SimSnapshot` ABI layout with `offset_of!` tests, clamps non-finite `f32` inputs (`NaN`, `±Inf`) to safe nominals, and advances arbitrarily large `step_ms` deltas in `O(1)` time. The TypeScript reader verifies pointer alignment and bounds before creating cached `DataView` views over WASM linear memory.
- **Scoped stylesheet isolation:** Interactive labs embedded inside MDX datasheets are isolated with CSS `@scope (.datasheet-prose) to (.not-prose)` so article typography never leaks into simulator controls or LCD cells.
- **Real accessibility & print support:** Minimum `12 px` readable UI text, `44 px` touch targets on header controls, focusable scroll containers for wide tables/equations/SVGs, throttled `aria-live` updates, real `prefers-reduced-motion: reduce` behavior in both CSS and JS loops, and `@media print` datasheet rules.
- **Split-accent contrast:** Light mode pairs a vivid orange non-text accent (`--accent-primary`) with a darker AA-compliant orange text token (`--accent-text`), preserving visual punch without failing contrast checks.
- **Audio lifecycle hygiene:** The optional piezo buzzer (`PiezoBuzzerAudio`) starts muted, handles `visibilitychange`/`pagehide`/`pageshow`/`dispose` cleanly, and guards against rapid async `AudioContext.resume()` races.

---

## Getting Started

### Prerequisites

- **Node** `>= 24.0.0` (matches `engines.node` in `package.json`; `node --test` runs TypeScript unit tests directly)
- **pnpm** (`packageManager` pinned to `pnpm@12.28.0`)
- **Rust** with the `wasm32-unknown-unknown` target (for `just verify` and `just wasm`)
- **`just`** task runner
- **`typst`** (for `just verify`, `just pdf`, and `just check-pdf`)
- **Chromium for Playwright** (`pnpm exec playwright install chromium`, for `just test-ui`)
- **Global `wrangler`** (`pnpm add -g wrangler`, only needed for `just preview` and `just ship`)

### Local Setup

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium   # only needed for browser tests
just dev
```

### Common Commands

Run `just` with no arguments to list all recipes.

| Command                         | What it does                                                                                                                                                                                                |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `just dev`                      | Start the local Astro dev server.                                                                                                                                                                           |
| `just verify`                   | Read-only quality gate: Biome CI, `astro check`, Node unit tests, `cargo test --locked`, WASM freshness check, Knip, `check-pdf`, `astro build`, and non-math KaTeX guard.                                  |
| `just fix`                      | Format and apply safe lint fixes with Biome.                                                                                                                                                                |
| `just test-ui [args]`           | Build `dist/` and run Playwright + axe against `astro preview` on port `4322` (never `astro dev`, so CSP and built assets match production).                                                                |
| `just wasm`                     | Test `crates/stm32-env-sim`, build release WASM, and update `src/assets/wasm/stm32_env_sim.wasm`.                                                                                                           |
| `just pdf`                      | Unpack pinned `@fontsource` IBM Plex WOFF1 files to static TTFs and compile `cv/omar-hamdan-cv.typ` deterministically to `public/omar-hamdan-cv.pdf`.                                                       |
| `just check-pdf`                | Compile `cv/omar-hamdan-cv.typ` deterministically to a temp file and verify byte equality with `public/omar-hamdan-cv.pdf` (read-only; also run inside `just verify`).                                      |
| `just preview`                  | Build and serve `dist/` locally via global `wrangler dev`.                                                                                                                                                  |
| `just ctx <sync\|diff\|bundle>` | Export live state (`portfolio-sync.txt` with Git snapshot, `docs/STATE.md`, `AGENTS.md`, `.agents/rules/*.md`, `Justfile` recipes, and Playwright routes), diffs, or XML bundles via `scripts/context.mjs`. |
| `just push` / `just ship`       | Release recipes (`ship` verifies once, runs Playwright once, pushes `main`, and deploys via global `wrangler`).                                                                                             |

`package.json` intentionally keeps only `dev`, `build`, and `preview` so `just` remains the single place for multi-toolchain commands.

---

## Verification & CI

Every change goes through two layers before shipping:

1. **`just verify`** (strictly read-only — never edits tracked files): checks formatting/linting, TypeScript/Astro diagnostics, deterministic Node unit tests (`tests/unit/`), locked Rust unit tests (14 tests covering FFI layout, `NaN`/`±Inf` clamping, `30.0% RH` quantization, `O(1)` stepping, and LED/buzzer logic), committed `.wasm` byte equality, unused files/exports via Knip, deterministic CV PDF freshness (`just check-pdf`), a clean static build, and a guard confirming non-math project pages carry zero KaTeX references.
2. **Playwright + axe** (`tests/e2e/`): visits all 10 routes at desktop (`1440×900`) and mobile (`390×844`) across both light and dark themes, asserting HTTP `200`, zero console/page errors, zero CSP violations (console and DOM `securitypolicyviolation`), zero WCAG 2.1 AA axe violations, theme persistence, `44 px` touch targets, reduced-motion behavior, and local-only font loading.

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) mirrors this pipeline (`just verify`, an explicit `just check-pdf` check, and `pnpm playwright test`) with cached `pnpm` and Rust build artifacts plus pinned `typst`.

Project status, locked decisions, overhaul slices, and model routing live in [`docs/STATE.md`](docs/STATE.md), which is updated alongside every coding slice.

---

## Repository Layout

```text
.
├── .agents/                     # Auto-loaded rules, shared skills, and mcp_config.json
├── .cargo/config.toml           # 16 KiB stack cap for wasm32-unknown-unknown
├── .github/workflows/ci.yml     # CI: verify, check-pdf, Playwright + axe
├── crates/stm32-env-sim/        # Zero-dep no_std Rust-WASM behavioral model
├── cv/omar-hamdan-cv.typ        # Typst source for the 1-page public CV
├── docs/STATE.md                # Tracked state, overhaul checklist, decisions, history
├── firmware/stm32-env-monitor/  # Verbatim COE 241L C firmware (main.c)
├── public/                      # Static root assets, _headers, robots.txt, compiled CV PDF
├── scripts/context.mjs          # Node CLI backing `just ctx sync|diff|bundle`
├── src/
│   ├── assets/wasm/             # Committed stm32_env_sim.wasm (8.6 KB)
│   ├── components/
│   │   ├── BusinessCard3D.astro # Interactive 3D engineering card section
│   │   ├── WorkbenchHero.astro  # Top-down Canvas 2D workbench hero section
│   │   ├── WorkSelector.astro   # Interactive project/lab index and spotlight
│   │   ├── chrome/              # Navbar, Footer, ThemeToggle
│   │   ├── datasheet/           # ProjectCard, SpecHeader, TableOfContents
│   │   ├── diagrams/            # Zero-JS token-driven SVG diagrams
│   │   ├── robot-car-sim/       # RobotCarBench component
│   │   ├── stm32-sim/           # Stm32EnvBench component
│   │   └── ui/                  # Badge, ButtonLink, CornerMarks, PageHeader
│   ├── content/projects/        # MDX project datasheets + Zod schema (src/content.config.ts)
│   ├── data/                    # site.ts, projects.ts (status, accents, work catalog)
│   ├── layouts/                 # BaseLayout (CSP, fonts, SEO) & ArticleLayout
│   ├── pages/                   # Static routes (/, /about, /projects, /labs, /404)
│   ├── scripts/                 # Theme, TOC spy, homepage modules, stm32-sim, robot-car-sim
│   └── styles/                  # OKLCH tokens.css, global.css, scoped prose.css
├── tests/
│   ├── e2e/                     # Modular Playwright + axe E2E, CSP, theme, and motion suite
│   └── unit/                    # Fast Node native TypeScript physics tests
├── AGENTS.md                    # Repo map, stack invariants, commands, local git rules
├── Justfile                     # Single task runner for all toolchains
└── wrangler.jsonc               # Cloudflare Workers Static Assets configuration
```

---

## Deployment

`pnpm astro build` outputs the static site to `dist/`. [`wrangler.jsonc`](wrangler.jsonc) deploys `dist/` to Cloudflare Workers Static Assets with `not_found_handling: "404-page"` and `html_handling: "auto-trailing-slash"`, while [`public/_headers`](public/_headers) attaches security headers and immutable caching for hashed `/_astro/*` assets.

After verifying locally with `just verify` and `just preview`, releases run from `main` via `just ship`.

---

## Author

**Omar Hamdan** — B.S. Computer Engineering student at the American University of Sharjah (Expected May 2028), seeking an 8-week Summer 2027 engineering internship (`COE 497`).

_Third-party references credited inside project writeups keep their own licenses (for example, the Carduino II chassis reference used in the NGN 110 robot car build is CC-BY). No repository-wide open-source license file is currently attached._

# Omar Hamdan — Computer Engineering Portfolio

Static multi-page portfolio for Omar Hamdan, Computer Engineering junior at the American University of Sharjah (AUS). Built with Astro 7, Tailwind CSS v4, IBM Plex fonts, and OKLCH Drafting Bench design tokens. Includes an interactive STM32L476RG behavioral simulator (`no_std` Rust-WASM), a projected-3D NGN 110 robot car hairpin simulator, a 1-page Typst CV pipeline, and Cloudflare Workers Static Assets hosting.

- Live site: [portfolio.omarmaherh.workers.dev](https://portfolio.omarmaherh.workers.dev)
- GitHub: [NoodleSoce](https://github.com/NoodleSoce)

## Prerequisites

- Node `>=24.0.0` (matches `engines.node` in `package.json`)
- `pnpm` (`packageManager` pinned to `pnpm@12.28.0`)
- Rust toolchain with the `wasm32-unknown-unknown` target (for `just verify` and `just wasm`)
- `just` task runner
- `typst` (for `just pdf` and `just check-pdf`)
- Global `wrangler` (`pnpm add -g wrangler`, only needed for `just preview` and `just ship`)
- Chromium for Playwright (`pnpm playwright install chromium`, for `just test-ui`)

## Commands

Run `just` with no arguments to list all recipes.

| Command                         | Description                                                                                                                                        |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `just dev`                      | Start the local Astro dev server (`pnpm astro dev`).                                                                                               |
| `just verify`                   | Read-only gate: Biome CI, Astro check, Node unit tests, locked Rust tests, WASM freshness check, Knip, production build, and non-math KaTeX check. |
| `just fix`                      | Apply Biome formatting and safe lint fixes (`pnpm biome check --write .`).                                                                         |
| `just test-ui [args]`           | Build the production site and run Playwright + axe UI/CSP/a11y tests against `astro preview`.                                                      |
| `just wasm`                     | Test `crates/stm32-env-sim`, build release WASM, and update `src/assets/wasm/stm32_env_sim.wasm`.                                                  |
| `just pdf`                      | Compile `cv/omar-hamdan-cv.typ` to `public/omar-hamdan-cv.pdf`.                                                                                    |
| `just check-pdf`                | Verify `cv/omar-hamdan-cv.typ` compiles cleanly without modifying tracked files.                                                                   |
| `just preview`                  | Build the site and serve `dist/` locally via global `wrangler dev`.                                                                                |
| `just ctx <sync\|diff\|bundle>` | Export repo context snapshots, diffs, or XML bundles via `scripts/context.mjs`.                                                                    |
| `just ship`                     | Human-only release command: `verify`, Playwright test suite, `push` (`main` only), then `wrangler deploy`.                                         |

## Directory Map

- `src/` — Astro pages, layouts, UI primitives, interactive lab components, TypeScript modules, OKLCH styles, MDX project writeups, and committed `stm32_env_sim.wasm`.
- `crates/stm32-env-sim/` — Zero-dependency `no_std` Rust-WASM behavioral model for the STM32L476RG environmental monitor.
- `firmware/stm32-env-monitor/` — Verbatim COE 241L bare-metal C source (`main.c`).
- `cv/` — Typst CV source (`cv/omar-hamdan-cv.typ`).
- `scripts/context.mjs` — Node 24+ CLI backing `just ctx sync|diff|bundle`.
- `tests/` — Fast Node native unit tests (`tests/unit/`) and Playwright + axe browser suite (`tests/ui.spec.ts`).
- `public/` — Static root assets (`favicon.svg`, `og-image.png`, `omar-hamdan-cv.pdf`, `robots.txt`, `_headers`).
- `.agents/` — Repo rules (`code-and-design.md`, `content-and-truth.md`) and shared agent skills.

## Deployment

`pnpm astro build` writes static output to `dist/`. `wrangler.jsonc` serves `dist/` via Cloudflare Workers Static Assets with `not_found_handling: "404-page"` and `html_handling: "auto-trailing-slash"`. Verify locally with `just verify` and `just preview`, then deploy manually from `main` with `just ship`.

# Omar Hamdan — Computer Engineering Portfolio

Static multi-page portfolio for Omar Hamdan, Computer Engineering junior at the American University of Sharjah (AUS). Built with Astro 7, Tailwind CSS v4, and OKLCH design tokens, with an interactive STM32L476RG lab backed by a hand-ported `no_std` Rust-WASM behavioral model, a Typst CV build recipe, and Cloudflare Workers Static Assets hosting.

- GitHub: [NoodleSoce](https://github.com/NoodleSoce)

## Prerequisites

- Node `>=24.0.0` (matches `engines.node` in `package.json`)
- `pnpm` (`packageManager` is pinned to `pnpm@12.28.0` in `package.json`)
- Rust toolchain with the `wasm32-unknown-unknown` target (required by `just verify` and `just wasm`)
- `just` task runner
- `typst` (only needed for `just pdf`)
- Chromium for Playwright (`pnpm playwright install chromium`, only needed for `just test-ui`)

`wrangler` is installed locally as a dev dependency via `pnpm install`.

## Commands

Run `just` with no arguments to list all recipes.

| Command               | Description                                                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `just dev`            | Start the local Astro dev server (`pnpm astro dev`).                                                                               |
| `just verify`         | Read-only check gate: Biome CI, Astro check, locked Rust tests, committed WASM freshness check, Knip, and production build.        |
| `just fix`            | Apply Biome formatting and safe lint fixes (`pnpm biome check --write .`).                                                         |
| `just test-ui [args]` | Build the production site and run the Playwright + axe UI suite against `astro preview`.                                           |
| `just wasm`           | Run simulator tests, build release WASM, and copy the binary to `src/assets/wasm/stm32_env_sim.wasm`.                              |
| `just pdf`            | Compile `cv/omar-hamdan-cv.typ` to `public/omar-hamdan-cv.pdf` with Typst.                                                         |
| `just preview`        | Build the site and serve `dist/` locally via `pnpm wrangler dev`.                                                                  |
| `just diff [args]`    | Write a git diff report to `portfolio-diff.txt` and print size/token stats (`[range]`, `--out`, `--stdout`, `--include-lockfile`). |
| `just bundle [args]`  | Write an XML context bundle to `portfolio-context.txt` and print size/token stats (`[path...]`, `--out`, `--stdout`).              |
| `just ship`           | Human-only release command: `just verify`, `just push`, then `just deploy`.                                                        |

Additional recipes: `just prune` (`pnpm knip`), `just upgrade` (`pnpm outdated`), and human-only `just push` (`git push origin main`) and `just deploy` (`just verify` + `pnpm wrangler deploy`). Coding agents must never run remote Git or deploy commands.

## Directory Map

- `src/` — Astro pages, layouts, components, scripts, data, styles, MDX content, and `src/assets/wasm/stm32_env_sim.wasm`.
- `crates/stm32-env-sim/` — Zero-dependency `no_std` Rust-WASM behavioral model for the STM32L476RG environmental monitor.
- `scripts/` — Node 24 scripts backing `just diff` and `just bundle`.
- `tests/` — Playwright + axe UI, accessibility, theme, and CSP suite run against `astro preview`.
- `public/` — Static root assets (`favicon.svg`, plus `omar-hamdan-cv.pdf` once compiled with `just pdf`).
- `cv/` — Typst CV source (`cv/omar-hamdan-cv.typ`, when present).
- `.agents/` — Repo rules and shared agent skills.

## Deployment

`pnpm astro build` writes static output to `dist/`. `wrangler.jsonc` serves `dist/` via Cloudflare Workers Static Assets with `not_found_handling: "404-page"` and `html_handling: "auto-trailing-slash"`. Verify locally with `just verify` and `just preview`, then deploy manually with `just deploy` or `just ship`.

# Omar Hamdan — Computer Engineering Portfolio

Personal portfolio for Omar Hamdan, a Computer Engineering junior at the American University of Sharjah (AUS). The site is a statically generated multi-page Astro 7 application styled with Tailwind CSS v4 and OKLCH design tokens. It includes interactive hardware labs built from a hand-ported `no_std` Rust-WASM behavioral model, a Typst CV pipeline, and deployment to Cloudflare Workers Static Assets.

- GitHub: [NoodleSoce](https://github.com/NoodleSoce)

## Prerequisites

The project is developed on Linux with Node 24 and `pnpm`, plus the Rust, Typst, and Cloudflare tooling used by optional workflows.

- Node 24 via [`mise`](https://mise.jdx.dev/) (`package.json` requires Node `>=24.0.0`)
- `pnpm` 12 or newer (`packageManager` is pinned in `package.json`)
- Rust toolchain with the `wasm32-unknown-unknown` target for the simulator crate
- `just` for repository tasks
- `typst` to compile the CV PDF (`just pdf`)
- `wrangler` for manual Cloudflare deployment (`just preview`, `just deploy`)

## Commands

Run `just` with no arguments to list available recipes.

| Command              | Description                                                                                                                 |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `just dev`           | Start the local Astro development server.                                                                                   |
| `just verify`        | Read-only verification gate: Biome CI, Astro check, Rust tests, committed WASM freshness check, Knip, and production build. |
| `just fix`           | Apply Biome formatting and safe lint fixes.                                                                                 |
| `just test-ui`       | Build the site and run the Playwright + axe UI suite against `astro preview`.                                               |
| `just wasm`          | Test the simulator crate, build release WASM, and update `src/assets/wasm/stm32_env_sim.wasm`.                              |
| `just pdf`           | Compile the Typst CV source to `public/omar-hamdan-cv.pdf`.                                                                 |
| `just preview`       | Build the production site and serve it locally with `wrangler dev`.                                                         |
| `just diff [range]`  | Write a git diff artifact to `portfolio-diff.txt` with size and token stats.                                                |
| `just bundle [path]` | Write an XML context bundle to `portfolio-context.txt` with size and token stats.                                           |
| `just ship`          | Human-only release flow: verify, push, then deploy.                                                                         |

Additional `just` recipes: `prune` runs Knip, `upgrade` checks outdated packages, and `push`/`deploy` are human-only remote operations. Agents must never run remote Git or deploy commands.

## Directory Map

- `src/` — Astro pages, layouts, components, scripts, data, styles, content, and committed WASM assets.
- `crates/` — Rust crates, including the `no_std` STM32L476RG behavioral simulator compiled to WebAssembly.
- `scripts/` — Node 24 utilities for `just diff` and `just bundle`.
- `tests/` — Playwright + axe UI, accessibility, theme, and CSP tests against the built preview server.
- `public/` — Static files served at the site root, including the compiled CV PDF and favicon.
- `cv/` — Typst source for the CV PDF when present.

## Deployment

The site builds to `dist/` and is served by Cloudflare Workers Static Assets as configured in `wrangler.jsonc`, with `404-page` handling and automatic trailing-slash HTML handling. Deployment is intentionally human-only: run `just preview` locally, and only run `just deploy` or `just ship` from a trusted local shell after verification passes.

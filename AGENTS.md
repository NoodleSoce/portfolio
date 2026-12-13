# AGENTS.md — Omar Hamdan Portfolio

## Project Map

- `src/styles/`: `tokens.css` (OKLCH Drafting Bench tokens) and `global.css` (Tailwind v4 + Fontsource + base rules).
- `src/data/site.ts`: Identity, AUS `COE 497` status, nav links, contact placeholders, focus areas, build log.
- `src/layouts/BaseLayout.astro`: HTML5 shell, metadata, skip link, inline theme script + CSP hash registration.
- `src/components/chrome/`: `Navbar.astro`, `Footer.astro`, `ThemeToggle.astro` (`>= 44px` targets, 1px borders).
- `src/components/bench/`: `LiveBench.astro` (dual-mode Canvas 2D hardware signal probe hero).
- `src/components/niri/`: `NiriStrip.astro` (Niri Wayland-inspired horizontal window-column strip).
- `src/components/stm32-sim/`: `Stm32EnvBench.astro` (interactive STM32 bench UI and WASM bridge).
- `src/assets/wasm/`: Compiled `stm32_env_sim.wasm` binary loaded by the bench.
- `src/scripts/theme.ts`: `localStorage` + `prefers-color-scheme` theme state and `THEME_INIT_SCRIPT`.
- `src/scripts/live-bench.ts`: Canvas 2D signal probe controller, theme observer, and telemetry sync.
- `src/scripts/niri-strip.ts`: Niri strip scroll-snap, keyboard navigation, Overview grid, and `bench:set-mode` dispatcher.
- `src/pages/`: `index.astro`, `projects/`, `labs/`, `notes.astro`, `about.astro`, and `404.astro`.
- `src/pages/labs/`: `index.astro` and `stm32-env-monitor.astro` interactive lab pages.
- `crates/stm32-env-sim/`: Zero-dep `no_std` Rust-WASM STM32 simulator crate.
- `scripts/bundle.mjs`: Node 24+ XML context bundler (`just bundle`).
- `scripts/diff.mjs`: Node 24+ file-backed git diff reporter (`just diff`).

## Stack Invariants

- Astro 7.x static MPA (`output: "static"`), Vite 8/Rolldown, Tailwind CSS v4 via `@tailwindcss/vite` (never `@astrojs/tailwind` or `tailwind.config.*`).
- Native `@view-transition { navigation: auto; }` only; never add `ClientRouter` or Lenis.
- Drafting Bench OKLCH tokens with `light-dark()`; zero hardcoded hex/rgb/hsl, zero `!important`.
- Native `security.csp`: any `<script is:inline>` hash must be registered via `Astro.csp?.insertScriptHash`; `security.csp.scriptDirective` includes `'wasm-unsafe-eval'` for WebAssembly instantiation.
- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), `@*` path aliases.
- Biome v2 only for lint/format (`html.experimentalFullSupportEnabled: true`); never install ESLint or Prettier.
- Knip (`pnpm knip`) must exit 0 with zero false positives.
- Cloudflare Workers Static Assets (`wrangler.jsonc`) with `assets.directory: "./dist"` and `not_found_handling: "404-page"`.

## `just` Commands

- `just dev` — Start local Astro dev server.
- `just wasm` — Build `crates/stm32-env-sim` (`wasm32-unknown-unknown --release`) and copy `stm32_env_sim.wasm` into `src/assets/wasm/`.
- `just check` — Run `pnpm biome check --write .`, `pnpm astro check`, and `pnpm astro build`.
- `just prune` — Run `pnpm knip` dead-code/dependency check.
- `just preview` — Build and serve locally via `wrangler dev`.
- `just upgrade` — Check `pnpm outdated`.
- `just diff [range]` — Write git diff artifact to `portfolio-diff.txt` via `scripts/diff.mjs` and print size/token stats (supports `--out`, `--stdout`, `--include-lockfile`).
- `just bundle [path]` — Write XML context bundle to `portfolio-context.txt` via `scripts/bundle.mjs` and print size/token stats.
- Human-only (never run by agents): `just push`, `just deploy`, `just ship`.

## Local Git Rules

- Agents may create autonomous local Conventional Commits (`feat(...)`, `fix(...)`, `chore(...)`, etc.) on `main` only after `just check` and `just prune` pass cleanly.
- Strictly forbidden: `git push`, `git push --force`, `git reset --hard`, interactive rebase (`git rebase -i`), `just deploy`, `just push`, or `just ship`.

## Browser Verification Checklist

- Check `/` and `/404` at desktop (`1440px`) and mobile (`390px`) with zero horizontal overflow.
- Verify all interactive chrome elements meet `>= 44px` touch targets.
- Toggle Light (Drafting Paper) and Dark (Anodized Carbon) modes; verify contrast and zero-flicker reload.
- Verify keyboard `Tab` / `Enter` navigation, skip link, visible focus rings, and `prefers-reduced-motion: reduce`.
- Verify zero runtime console errors and zero CSP violations on built output.

### Built-in Browser Pre-Flight

- Before opening `http://localhost:4321` in the browser tool, check `curl -sf http://localhost:4321/_astro/status`; if not running, start `pnpm astro dev --background` and wait until `/_astro/status` returns `200`, then stop the background server (`pnpm astro dev stop`) after verification.

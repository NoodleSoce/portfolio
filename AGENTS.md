# AGENTS.md — Omar Hamdan Portfolio

## Project Map

- `src/styles/`: `tokens.css` (OKLCH Drafting Bench CSS custom properties), `global.css` (Tailwind v4 `@theme inline` utility mappings, Fontsource imports, and base rules), and `prose.css` (MDX/article typography).
- `src/data/site.ts`: Identity, AUS `COE 497` status, nav links, and contact channels.
- `src/layouts/BaseLayout.astro`: HTML5 shell, metadata, skip link, inline theme script + CSP hash registration.
- `src/components/chrome/`: `Navbar.astro`, `Footer.astro`, `ThemeToggle.astro` (`>= 44px` targets, 1px borders).
- `src/components/stm32-sim/`: `Stm32EnvBench.astro` (interactive STM32L476RG bench UI and WASM bridge; compact hero variant on `/` and full variant on `/labs` and `/projects`).
- `src/components/robot-car-sim/RobotCarBench.astro`: Projected-3D robot car open-loop vs. closed-loop hairpin simulator bench UI.
- `src/assets/wasm/`: Committed `stm32_env_sim.wasm` binary loaded by the bench.
- `src/scripts/theme.ts`: `localStorage` + `prefers-color-scheme` theme state and `THEME_INIT_SCRIPT`.
- `src/scripts/stm32-sim.ts`: STM32L476RG WASM simulator controller, polling loop, and buzzer audio toggle.
- `src/scripts/robot-car-sim/`: `physics.ts`, `renderer.ts`, and `controller.ts` for the robot car hairpin simulator.
- `src/pages/`: `index.astro`, `projects/`, `labs/`, `notes.astro`, `about.astro`, and `404.astro`.
- `src/pages/labs/`: `index.astro`, `stm32-env-monitor.astro`, and `robot-car-sim.astro` interactive lab pages.
- `crates/stm32-env-sim/`: Zero-dep `no_std` Rust-WASM STM32L476RG hand-ported behavioral model crate.
- `scripts/bundle.mjs`: Node 24+ XML context bundler (`just bundle`).
- `scripts/diff.mjs`: Node 24+ file-backed git diff reporter (`just diff`).
- `scripts/sync.mjs`: Node 24+ compact web-chat context snapshot (`just sync`).
- `tests/ui.spec.ts`: Playwright + axe UI suite covering all 11 routes (zero disabled axe rules), viewports, themes, console/page errors, and CSP violations.
- `.agents/rules/`: Repo rules for Antigravity; `.agents/skills/`: shared skills for Antigravity and OpenCode.

## Stack Invariants

- Astro 7.x static MPA (`output: "static"`), Vite 8/Rolldown, Tailwind CSS v4 via `@tailwindcss/vite` (never `@astrojs/tailwind` or `tailwind.config.*`).
- Native `@view-transition { navigation: auto; }` only; never add `ClientRouter` or Lenis.
- Tailwind CSS v4 `@theme inline` utilities (in `src/styles/global.css`) where possible; avoid piling up arbitrary `[var(--...)]` values. Drafting Bench OKLCH tokens with `light-dark()`; zero hardcoded hex/rgb/hsl, zero `!important`. Use `color-mix(in oklab, ...)` for warm/cool tints.
- Typography: IBM Plex Sans + IBM Plex Mono via Astro 7 native `fonts` API (`fontProviders.npm({ remote: false })`, Geist retired).
- Native `security.csp`: any `<script is:inline>` hash must be registered via `Astro.csp?.insertScriptHash`; `security.csp.scriptDirective` includes `'wasm-unsafe-eval'` for WebAssembly instantiation.
- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), `@*` path aliases.
- Biome v2 only for lint/format (`html.experimentalFullSupportEnabled: true`); never install ESLint or Prettier.
- Knip (`pnpm knip`) must exit 0 with zero false positives.
- Cloudflare Workers Static Assets (`wrangler.jsonc`) with `assets.directory: "./dist"` and `not_found_handling: "404-page"`.
- MCU ground truth is `STM32L476RG` everywhere. The simulator is a hand-ported `no_std` Rust-WASM behavioral model; do not claim register-level or bit-level accuracy.
- Contact & privacy policy: `omarmaherh@tutamail.com` is intentionally kept on the website (`Footer`, `/about`), still omitted from the Typst CV PDF (`cv/omar-hamdan-cv.typ`) for now, and phone number stays omitted everywhere.
- Shell environment: CachyOS Linux with `fish` shell. Never emit raw bash heredocs.

## `just` Commands

- `just dev` — Start local Astro dev server.
- `just verify` — Read-only verification gate: Biome CI, Astro check, Rust tests, committed WASM freshness check, Knip, and Astro build.
- `just fix` — Apply Biome formatting and safe lint fixes (the only mutating lint command).
- `just test-ui [args]` — Build the site and run Playwright + axe UI tests against `astro preview`.
- `just wasm` — Test `crates/stm32-env-sim`, build release WASM (`wasm32-unknown-unknown`), and copy `stm32_env_sim.wasm` into `src/assets/wasm/`.
- `just pdf` — Compile `cv/omar-hamdan-cv.typ` to `public/omar-hamdan-cv.pdf` with Typst.
- `just prune` — Run `pnpm knip` dead-code/dependency check.
- `just preview` — Build and serve locally via `wrangler dev`.
- `just upgrade` — Check `pnpm outdated`.
- `just diff [range]` — Write git diff artifact to `portfolio-diff.txt` via `scripts/diff.mjs` and print size/token stats (supports `--out`, `--stdout`, `--include-lockfile`).
- `just bundle [path...]` — Write XML context bundle to `portfolio-context.txt` via `scripts/bundle.mjs` and print size/token stats (supports `--out`, `--stdout`).
- `just sync` — Write compact untracked `portfolio-sync.txt` web-chat context snapshot via `scripts/sync.mjs`.
- Human-only (never run by agents): `just push`, `just deploy`, `just ship`.

## Local Git Rules

- Agents may create local Conventional Commits (`feat(...)`, `fix(...)`, `chore(...)`, `docs(...)`, etc.) on a feature branch (never directly on `main`) only after `just verify` passes cleanly.
- Human-only remote Git & deploy: strictly forbidden for agents are `git push`, `git push --force`, `git reset --hard`, interactive rebase (`git rebase -i`), `just push`, `just deploy`, and `just ship`.

## Shared Skills

Antigravity and OpenCode both load repo-local skills from `.agents/skills/<name>/SKILL.md`. Load the relevant skill before starting the matching task:

- `.agents/skills/portfolio-verify/SKILL.md` — Verification ladder and clean-status check.
- `.agents/skills/hardware-fact-check/SKILL.md` — STM32L476RG ground truth and banned overclaims.
- `.agents/skills/tailwind-token-cleanup/SKILL.md` — `@theme` utility migration and token hygiene.
- `.agents/skills/rust-test-writer/SKILL.md` — `no_std`-friendly Rust unit test patterns.
- `.agents/skills/web-design-guidelines/SKILL.md` — UI, accessibility, and CSS invariants.
- `.agents/skills/webapp-testing/SKILL.md` — Playwright + axe testing against preview build.
- `.agents/skills/verification-before-completion/SKILL.md` — Pre-commit checks, scope review, and local-only commit rule.

## Browser Verification Checklist

- Check `/` and `/404` at desktop (`1440px`) and mobile (`390px`) with zero horizontal overflow.
- Verify all interactive chrome elements meet `>= 44px` touch targets.
- Toggle Light (Drafting Paper) and Dark (Anodized Carbon) modes; verify contrast and zero-flicker reload.
- Verify keyboard `Tab` / `Enter` navigation, skip link, visible focus rings, and `prefers-reduced-motion: reduce`.
- Verify zero runtime console errors and zero CSP violations on built output (`just test-ui`).

### Built-in Browser Pre-Flight

- Before opening `http://localhost:4321` in the browser tool, check `curl -sf http://localhost:4321/_astro/status`; if not running, start `pnpm astro dev --background` and wait until `/_astro/status` returns `200`, then stop the background server (`pnpm astro dev stop`) after verification.

## Active Roadmap Pointer

- Phase 1, Phase 2, and Phase 3 (`3A`, `3B`, `3C`) complete (content, Typst CV, focused STM32 homepage, projected-3D robot car hairpin simulator, Rust-WASM hardening, a11y/motion/mobile, and OKLCH/IBM Plex/SEO/print/edge shipped).
- Next: Claude Opus 5.5 High Creative UI critique -> Slice 3D (vivid orange accent, `scriptDirective` warning cleanup, Opus polish) -> Phase 4 cleanup & CI.
- `AGENTS.md` is the repo-side mirror synced from web-chat `save state`.

---

trigger: glob
globs: "src/content/**, src/pages/**, cv/**"
description: "Verified identity, coursework, skills, project ground truth, do-not-claim guardrails, privacy/GPA placement, and plain-English engineering voice."
---

# Content, Ground Truth & Voice

## Verified Identity, Coursework, Skills & Honors

- **Identity:** Omar Hamdan (`Omar Maher Hamdan` on CV) — B.S. Computer Engineering junior at the American University of Sharjah (AUS), Dubai, UAE; Expected May 2028; seeking an 8-week Summer 2027 engineering internship (`COE 497`).
- **Completed Coursework:**
  - `COE 221` — Digital Systems
  - `COE 241` — Microcontrollers
  - `COE 371` — Computer Networks I
  - `ELE 211/241/340` — Circuits & Electronics
  - `CMP 305` — Data Structures & Algorithms
  - `MTH 221` — Linear Algebra
  - `NGN 211` — Probability & Statistics
- **Upcoming Coursework (must be labeled upcoming):**
  - `COE 341` — Computer Architecture
  - `CMP 310` — Operating Systems
  - `ELE 320` — Signal Processing and Communications
- **Technical Skills Grouping (single-sourced in `src/data/profile.json` for `cv/omar-hamdan-cv.typ` and `src/pages/about.astro`):**
  - **Languages:** `C`, `C++`, `Python`, `TypeScript`, `ARM Assembly`, `Bash`, `MATLAB`
  - **Hardware & Systems:** `STM32`, `Linux`, `Podman`, `Git`
  - **Software, Web & Data:** `Astro`, `SQLite`, `NumPy`, `Pandas`
  - **Coursework & Familiar:** `React`, `PostgreSQL`, `KiCad`, `Docker`, `Rust (WASM)`
- **Honors & Competitions:**
  - Academic Distinction Scholarship — American University of Sharjah
  - Two-Time National 1st Place — UAE iCodeJr Code Battle (Grades 11 & 12)
  - 2nd Overall (out of 700+ students) — 22nd AUS NGN110 EcoVelocity Arduino Car Challenge (Fall 2024)

## Verified Project Ground Truth (Zero Fabrication)

1. **STM32L476RG Environmental Monitor (`COE 241L`, `status: "completed"`):**
   - **MCU & compat:** Targets `STM32L476RG` (`RCC->AHB2ENR |= 5UL` enables `GPIOA` + `GPIOC`; `GPIOB` is delegated to external `lcd.h`). Simulated in Proteus on `STM32F401VE` + `proteus_l476_compat.h` — never confuse the target MCU with the Proteus compat chip.
   - **Sensors & I/O:** 12-bit sequential `ADC1` (`V_ref = 3.3 V`) on `PC0` (`TC1047A` temp), `PC1` (inverted `APDS-9002` light, `1 kΩ` pull-up, `Dark` strictly `V_light > 3.0 V`), `PC2` (`HIH-5030` humidity); active-low `PC11–PC13` buttons (`4.7 kΩ` pull-ups + `470 Ω` series); `PA4–PA7` LEDs; `PA8`/`PA10`/`PB3–PB5`/`PB10` `LM016L` 16×2 LCD; `PA9` -> `2N2222` -> `5 V` piezo buzzer + `1N4007` flyback diode.
   - **Quantization edge:** `30.0% RH` truncates to 12-bit code `1402` (`29.9977%` ideal, `29.76%` recorded in Proteus with an unlogged raw ADC count offset), triggering `Low`.
   - **Simulator honesty:** `crates/stm32-env-sim` is a hand-ported `no_std` Rust-WASM behavioral model.
   - **Do Not Claim:** `"Register-accurate"`, `"bit-accurate"`, `"exact C"`, `"Timer IRQ"` for the `16 ms` simulated polling loop, cycle-accurate behavior, or confusing `STM32F401VE` with `STM32L476RG`.

2. **Self-Hosted Debian Home Server (`status: "in-progress"`):**
   - **Hardware & OS:** Repurposed HP EliteBook (`i5-8265U`, `16 GB` DDR4, `512 GB` SSD) targeting headless Debian 13.8 (Trixie) with full-disk LUKS encryption.
   - **Architecture:** Native `systemd` core (`NetBird` primary / `Tailscale` backup, `AdGuard Home`, `Caddy`, `CrowdSec` intrusion prevention and Caddy bouncer, `Beszel Agent`, `journald` `200M` cap, `restic`) + rootless Podman Quadlets (`Authelia` `forward_auth` SSO/2FA, `Forgejo`, `Beszel`, `Uptime Kuma`, `ntfy`) + planned Raspberry Pi 5 (`16 GB`) for `Prometheus + Grafana + Loki` and hardware bench.
   - **Do Not Claim:** Unmeasured live telemetry (power draw, RAM usage, battery care, restore time, PCIe AER/ASPM SSD-freeze root cause). Keep all unmeasured telemetry marked `TBD` until measured post-install.

3. **3D-Printed Autonomous Robot Car (`NGN 110`, Fall 2024, `status: "completed"`):**
   - **Build & result:** 5-person student team led by Omar; placed **2nd overall out of 700+ students** on the time-vs-weight score across the `13.14 m` hairpin track. Modified roughly half of the open-source Carduino II CAD models in FreeCAD (PLA+ chassis wings, bearing-seated wheel hubs, 2:1 herringbone rear gear). Powered by an `A2212 1000KV` brushless motor, `MG90S` metal-gear steering servo, `4200 mAh` 3S LiPo (`~850 g` total), and hand-soldered perfboard harness; swapped from a damaged Arduino Nano to an `ELEGOO UNO R3` pre-race running open-loop timed path control in Arduino C/C++.
   - **Timing & Rev 2:** `~4.5–5.5 s` (`< 4.5 s` in faster tests) is an approximate stopwatch/video estimate only (official time unpublished). Rev 2 closed-loop (`575 g`, speed PI + gyro yaw-hold + optional IR edge centering) is a **proposed design modeled in `/labs/robot-car-sim` — NOT built on physical hardware**.
   - **Do Not Claim:** `SUNLU`, `"ocean-recycled plastic"`, `"heat-resistant PLA"`, `"custom PCB"`, `"200 V BEC spike"`, `"Nano couldn't supply current to the brushless motor"`, `"sodium-hydrogen batteries"`, `"12 V Li-ion"`, aerodynamic downforce, guessed ESC model or amp rating, teammate names, instructor names, or AUS student IDs.

## Privacy & GPA Placement (Locked)

- Omit Omar's phone number and LinkedIn everywhere (`cv/`, `src/`, `docs/`, Git).
- Keep contact email strictly in `cv/omar-hamdan-cv.typ` and `public/omar-hamdan-cv.pdf` only — zero email string, `mailto:` link, or copy-email UI in website HTML (`src/`), and omit literal email strings from repo docs and rules.
- Keep GPA strictly in `cv/omar-hamdan-cv.typ` and `public/omar-hamdan-cv.pdf` only — omit from `/about`, all website pages, and repo docs and rules.

## Plain-English Engineering Voice

- Write directly and concretely in Omar Hamdan's voice (AUS Computer Engineering junior, Expected May 2028, seeking 8-week Summer 2027 `COE 497` internship).
- Lead intros, summaries, and _At a Glance_ blocks with plain English before diving into register/circuit specifics.
- Avoid AI hype words (`"delve"`, `"tapestry"`, `"cutting-edge"`, `"seamless"`, `"leveraging"`, `"testament"`), inflated claims, or filler transitions.

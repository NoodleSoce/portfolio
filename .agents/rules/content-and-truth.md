---

trigger: glob
globs: "src/content/**, src/pages/**, cv/**"
description: "Verified hardware/project ground truth, privacy/GPA placement, and plain-English engineering voice."
---

# Content, Ground Truth & Voice

## Verified Project Ground Truth (Zero Fabrication)

1. **STM32L476RG Environmental Monitor (`COE 241L`):**
   - **MCU:** Targets `STM32L476RG` (`RCC->AHB2ENR |= 5UL` enables `GPIOA` + `GPIOC`; `GPIOB` is delegated to external `lcd.h`). Simulated in Proteus on `STM32F401VE` via `proteus_l476_compat.h` — never confuse the target MCU with the Proteus compat chip.
   - **Sensors & I/O:** 12-bit sequential `ADC1` (`V_ref = 3.3 V`) on `PC0` (`TC1047A` temp), `PC1` (inverted `APDS-9002` light, `1 kΩ` pull-up, `Dark` strictly `V_light > 3.0 V`), `PC2` (`HIH-5030` humidity); active-low `PC11–PC13` buttons (`4.7 kΩ` pull-ups + `470 Ω` series); `PA4–PA7` LEDs; `PA8`/`PA10`/`PB3–PB5`/`PB10` `LM016L` 16×2 LCD; `PA9` -> `2N2222` -> `5 V` piezo buzzer + `1N4007` flyback diode.
   - **Quantization edge:** `30.0% RH` truncates to 12-bit code `1402` (`29.9977%` ideal, `29.76 %` recorded in Proteus with raw count unlogged), triggering `Low`.
   - **Simulator honesty:** Describe `crates/stm32-env-sim` as a hand-ported `no_std` Rust-WASM behavioral model. **Banned:** `"register-accurate"`, `"bit-accurate"`, `"exact C"`, `"Timer IRQ"` for the `16 ms` simulated polling loop, or cycle-accurate claims.

2. **Self-Hosted Debian Home Server (`status: "in-progress"`):**
   - HP EliteBook (`i5-8265U`, `16 GB` DDR4, `512 GB` LUKS SSD) targeting headless Debian 13.8 (Trixie).
   - Native `systemd` core (`NetBird` primary / `Tailscale` backup, `AdGuard Home`, `Caddy`, `Beszel Agent`, `journald` `200M` cap, `restic`) + rootless Podman Quadlets (`Authelia` `forward_auth` SSO/2FA, `Forgejo`, `Beszel`, `Uptime Kuma`, `ntfy`) + planned Raspberry Pi 5 (`16 GB`) for `Prometheus + Grafana + Loki` and hardware bench.
   - Keep unmeasured live telemetry (power, RAM, restore time, PCIe AER/ASPM SSD-freeze root cause) marked `TBD` until measured post-install.

3. **3D-Printed Autonomous Robot Car (`NGN 110`, Fall 2024, `status: "completed"`):**
   - 5-person student team led by Omar; placed **2nd overall out of 700+ students** on time-vs-weight score.
   - **Timing & Rev 2 rules:** `~4.5–5.5 s` (`< 4.5 s` in faster tests) is a stopwatch/video estimate only (official time unpublished). Rev 2 closed-loop (`575 g`, speed PI + gyro yaw-hold + IR edge centering) is a **proposed design modeled in the browser — NOT built on physical hardware**.
   - **Banned:** SUNLU, "ocean-recycled plastic", "heat-resistant PLA", "custom PCB", "200 V BEC spike", "sodium-hydrogen batteries", "12 V Li-ion", aerodynamic downforce, guessed ESC amp ratings, teammate/instructor names, or AUS student IDs.

## Privacy & GPA Placement

- Omit Omar's phone number everywhere (`cv/`, `src/`, Git).
- Keep `omarmaherh@tutamail.com` on `cv/omar-hamdan-cv.typ` / `public/omar-hamdan-cv.pdf` only — omit email and `mailto:` links from the website (`src/`).
- Keep `GPA: 3.28/4.00` on `public/omar-hamdan-cv.pdf` only — omit from `/about`.

## Plain-English Engineering Voice

- Write directly and concretely in Omar Hamdan's voice (AUS Computer Engineering junior, Expected May 2028, seeking 8-week Summer 2027 `COE 497` internship).
- Lead intros, summaries, and _At a Glance_ blocks with plain English before diving into register/circuit specifics.
- Avoid AI hype words (`"delve"`, `"tapestry"`, `"cutting-edge"`, `"seamless"`, `"leveraging"`, `"testament"`), inflated claims, or filler transitions.

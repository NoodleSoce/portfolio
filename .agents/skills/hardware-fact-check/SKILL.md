---

name: hardware-fact-check
description: "Verify STM32L476RG hardware claims and remove simulator overclaims."
---

# Hardware Fact Check

Use this skill whenever editing copy, data, labs, or simulator code that describes the STM32 environment monitor hardware or behavior.

## Ground Truth

- **MCU:** `STM32L476RG` everywhere. Never write `STM32F4` or imply another family.
- **GPIO clock enable:** `RCC->AHB2ENR` is the STM32L476 register that enables GPIO port clocks.
- **Sensors and display:**
  - `TC1047A` analog temperature sensor
  - `APDS-9002` ambient light sensor
  - `HIH-5030` humidity sensor
  - `LM016L` 16x2 character LCD
- **Pins and output path:**
  - `PC11–PC13` for the LCD control lines as documented by the bench wiring
  - `PA4–PA7` for the analog/LCD signal group documented by the design
  - `PA9` drives the `2N2222` transistor stage, which switches the 5 V piezo and `1N4007` flyback diode
- **Quantization edge:** `30.0% RH` is the documented quantization edge; keep copy and tests consistent with it.
- **Simulator identity:** describe `crates/stm32-env-sim` as a hand-ported `no_std` Rust-WASM behavioral model.

## Banned Overclaims

Never use these phrases or equivalent claims in UI copy, docs, comments, tests, or commit messages:

- "register-accurate"
- "bit-accurate"
- "compiles the exact C"
- "Timer IRQ" for the 16 ms polling loop (it is polling, not an interrupt)
- Claims that the WASM model is cycle-accurate, emulates the full STM32 peripheral set, or runs original firmware binaries

## Review Checklist

- Search changed copy and comments for `STM32F4`, `register-accurate`, `bit-accurate`, `exact C`, and `Timer IRQ`.
- Confirm every pin name, peripheral register, sensor part number, and passive component matches the ground truth above.
- Prefer behavioral language: readings, quantization steps, clamping, and display updates rather than hardware-exact timing claims.
- After edits, run `just verify`; run `just test-ui` if user-facing lab copy or behavior changed.
- If Rust logic changes, run `just wasm` and re-verify the committed WASM artifact.

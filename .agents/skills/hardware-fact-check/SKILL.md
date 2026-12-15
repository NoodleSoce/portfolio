---

name: hardware-fact-check
description: "Verify STM32L476RG hardware specs, pin mappings, and simulator claims against ground truth and strip overclaims. Load whenever editing copy, MDX writeups, lab UI, comments, or simulator code referencing the STM32 environmental monitor."
---

# Hardware Fact Check

## Ground Truth

- **MCU:** `STM32L476RG` everywhere. Never write `STM32F4` or imply another STM32 family.
- **GPIO clock enable:** `RCC->AHB2ENR |= 5UL` enables `GPIOA` (bit 0) and `GPIOC` (bit 2).
- **Analog sensor inputs (12-bit `ADC1`, `V_ref = 3.3 V`):**
  - `PC0` (`ADC1 Ch1`): `TC1047A` analog temperature sensor
  - `PC1` (`ADC1 Ch2`): `APDS-9002` ambient light sensor (inverted `1 kΩ` pull-up; `Dark` strictly when `V_light > 3.0 V`)
  - `PC2` (`ADC1 Ch3`): `HIH-5030` ratiometric humidity sensor
- **Digital controls & outputs:**
  - `PC11–PC13`: active-low push buttons (`PC11` power latch, `PC12` selector MSB, `PC13` selector LSB) with external `4.7 kΩ` pull-ups and `470 Ω` series resistors
  - `PA4–PA7`: active-high alert LEDs (`PA4` Status, `PA5` Hot+Dark, `PA6` single-fault XOR, `PA7` Hot+Humid)
  - `PA8` (`RS`), `PA10` (`E`), `PB3–PB5`, `PB10` (`D4–D7`): `LM016L` 16×2 HD44780 LCD (4-bit parallel)
  - `PA9`: drives a `2N2222` NPN transistor switching the `5 V` piezo buzzer with a `1N4007` flyback diode
- **Quantization edge:** `30.0% RH` truncates to 12-bit code `1402` (`29.9977%` ideal), triggering `Low` while 2-decimal LCD rounding can print `30.00 %`.
- **Simulator identity:** describe `crates/stm32-env-sim` as a hand-ported `no_std` Rust-WASM behavioral model.

## Banned Overclaims

Never use these phrases or equivalents in UI copy, docs, comments, tests, or commit messages:

- `"register-accurate"` or `"bit-accurate"`
- `"compiles the exact C"` or claims that WASM executes original firmware binaries
- `"Timer IRQ"` for the `16 ms` fast-polling loop (it is polling, not a hardware interrupt)
- Claims of cycle-accurate timing or full STM32 peripheral emulation

## Review Steps

1. Search changed files for `STM32F4`, `register-accurate`, `bit-accurate`, `exact C`, and `Timer IRQ`.
2. Check every pin, register, sensor part number, and passive component against the ground truth above.
3. Prefer behavioral phrasing (quantization, thresholds, fault truth table, polling period) over hardware-exact timing claims.
4. Run `just verify`; also run `just test-ui` if lab UI copy/behavior changed, and `just wasm` if Rust logic changed.

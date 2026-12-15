---

name: rust-test-writer
description: "Write deterministic, no_std-friendly Rust unit tests for simulator crates and verify with `cargo test --locked`. Load when adding or modifying Rust code or tests under `crates/`."
---

# Rust Test Writer

## Constraints

- Keep `crates/stm32-env-sim` zero-dependency and `no_std`-clean on `wasm32` (`#![cfg_attr(target_arch = "wasm32", no_std)]`). Use `core` primitives in production paths.
- Use deterministic inputs only; never introduce wall-clock time, OS threads, or randomness.
- Test public behavioral contracts and FFI guarantees rather than private helper internals.

## Required Coverage Patterns

- **FFI layout assertions:** Use `core::mem::offset_of!`, `size_of`, and `align_of` to lock `#[repr(C)] SimSnapshot` (108 bytes) across the Rust/WASM linear-memory boundary.
- **Non-finite input clamping:** Test `f32::NAN`, `f32::INFINITY`, and `f32::NEG_INFINITY` on every sensor input or conversion path; assert finite, in-bounds outputs.
- **Large `step_ms` stability:** Pass very large `step_ms` values (e.g., `u32::MAX` or multi-hour deltas) and assert bounded O(1) execution and valid state without per-millisecond loops.
- **Deterministic boundaries:** Cover zero, max, midpoint, and the `30.0% RH` 12-bit quantization edge (`adc1_raw[2] == 1402`, `rh < 30.0`, `Low`).
- **Polling terminology:** Test the `16 ms` fast-polling mode accurately; do not describe or assert it as a hardware timer interrupt in new comments or names.

## Test Structure

- Place unit tests in `#[cfg(test)] mod tests` alongside the tested module.
- Name tests after the contract (e.g., `snapshot_layout_matches_ffi_contract`, `non_finite_inputs_clamp_safely`, `large_step_ms_is_bounded`).
- Assert exact numeric/bitmask values (`adc1_raw`, `gpioa_odr`, `flags`); only assert formatted LCD strings when formatting is the contract.

## Verification

1. Run `cargo test --locked --manifest-path crates/stm32-env-sim/Cargo.toml` (always `--locked` so `Cargo.lock` never drifts).
2. If runtime behavior or FFI layout changed, run `just wasm` to refresh `src/assets/wasm/stm32_env_sim.wasm`.
3. Finish with `just verify`.

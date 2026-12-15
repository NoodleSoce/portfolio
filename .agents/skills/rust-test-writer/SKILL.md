---

name: rust-test-writer
description: "Write no_std-friendly Rust unit tests for simulator crates and verify them with cargo test --locked."
---

# Rust Test Writer

Use this skill when adding or updating tests under `crates/`.

## Constraints

- Keep the simulator crate zero-dependency and `no_std`-friendly. Tests should use `core` assertions and avoid `std`-only facilities in production paths.
- Do not add floating-point or timing dependencies that require OS threads, wall-clock time, or randomness; use deterministic values and fixed sequences.
- Test public behavior and documented contracts rather than private implementation details.

## Required Test Patterns

- **FFI layout assertions:** Use `core::mem::offset_of!` (and size/alignment assertions where relevant) to lock struct field layout expected across the Rust/WASM boundary.
- **Non-finite input clamping:** Cover `NaN`, `+Inf`, and `-Inf` inputs for every analog conversion or clamping path. Assert outputs are finite and within documented bounds.
- **Large `step_ms` stability:** Pass very large `step_ms` values and assert O(1)-style bounded computation and stable state. Do not loop once per simulated millisecond; verify repeated small steps and one large step stay consistent with the design contract.
- **Deterministic edge cases:** Include boundary values such as zero, maximum, midpoints, and the `30.0% RH` quantization edge. Assert exact expected outputs derived from the behavioral model.
- **Clock-domain behavior:** Keep the 16 ms polling model explicit; do not describe or test it as a timer interrupt.

## Suggested Structure

- Group tests in a `#[cfg(test)] mod tests` block inside the module under test.
- Name tests for the contract, such as `layout_offsets_match_ffi_contract`, `nan_and_infinity_are_clamped`, and `large_step_is_bounded`.
- Keep expected numeric outputs explicit; avoid snapshotting display strings unless the formatting itself is the contract.

## Verification

- Run the crate tests with the locked manifest:
  - `cargo test --locked --manifest-path crates/stm32-env-sim/Cargo.toml`
- For layout, behavior, or output changes that alter the shipped binary, run `just wasm` to rebuild and update `src/assets/wasm/stm32_env_sim.wasm`.
- Finish with `just verify`; commit only after it passes.
- Never run `cargo` commands that mutate `Cargo.lock` unintentionally; `--locked` is required for verification.

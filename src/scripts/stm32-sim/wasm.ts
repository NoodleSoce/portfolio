import wasmUrl from "@assets/wasm/stm32_env_sim.wasm?url";

import type { SimSnapshotView, SimWasmExports } from "./types";

const EXPECTED_SNAPSHOT_SIZE = 108;
const EXPECTED_SNAPSHOT_ALIGN = 4;

function isSimWasmExports(
  exports: WebAssembly.Exports,
): exports is WebAssembly.Exports & SimWasmExports {
  return (
    exports.memory instanceof WebAssembly.Memory &&
    typeof exports.sim_reset === "function" &&
    typeof exports.sim_set_sensors === "function" &&
    typeof exports.sim_set_buttons === "function" &&
    typeof exports.sim_set_irq_mode === "function" &&
    typeof exports.sim_step_ms === "function" &&
    typeof exports.sim_snapshot_ptr === "function" &&
    typeof exports.sim_snapshot_size === "function"
  );
}

export async function instantiateSimWasm(): Promise<SimWasmExports> {
  const response = await fetch(wasmUrl);
  if (!response.ok) {
    throw new Error(`Unable to fetch STM32 WASM binary (HTTP ${response.status}).`);
  }

  let instance: WebAssembly.Instance;
  if (typeof WebAssembly.instantiateStreaming === "function") {
    try {
      const streamed = await WebAssembly.instantiateStreaming(response.clone());
      instance = streamed.instance;
    } catch {
      const bytes = await response.arrayBuffer();
      const loaded = await WebAssembly.instantiate(bytes);
      instance = loaded.instance;
    }
  } else {
    const bytes = await response.arrayBuffer();
    const loaded = await WebAssembly.instantiate(bytes);
    instance = loaded.instance;
  }

  if (!isSimWasmExports(instance.exports)) {
    throw new Error("STM32 WASM module does not match expected C ABI exports.");
  }

  const size = instance.exports.sim_snapshot_size();
  if (size !== EXPECTED_SNAPSHOT_SIZE) {
    throw new Error(
      `Unexpected SimSnapshot size: got ${size}, expected ${EXPECTED_SNAPSHOT_SIZE}.`,
    );
  }

  return instance.exports;
}

function assertValidSnapshotBounds(buffer: ArrayBuffer, ptr: number): void {
  if (!Number.isSafeInteger(ptr) || ptr < 0) {
    throw new RangeError(`Invalid SimSnapshot pointer: ${ptr}.`);
  }
  if (ptr % EXPECTED_SNAPSHOT_ALIGN !== 0) {
    throw new RangeError(
      `Misaligned SimSnapshot pointer: ${ptr} is not ${EXPECTED_SNAPSHOT_ALIGN}-byte aligned.`,
    );
  }
  if (ptr + EXPECTED_SNAPSHOT_SIZE > buffer.byteLength) {
    throw new RangeError(
      `SimSnapshot bounds [${ptr}, ${ptr + EXPECTED_SNAPSHOT_SIZE}) exceed WASM linear memory (${buffer.byteLength} bytes).`,
    );
  }
}

export function createSnapshotReader(exports: SimWasmExports, ptr: number): () => SimSnapshotView {
  let cachedView: DataView | null = null;
  let cachedLcdBytes: Uint8Array | null = null;

  const ensureViews = (buf: ArrayBuffer): { view: DataView; lcdBytes: Uint8Array } => {
    if (cachedView === null || cachedLcdBytes === null || cachedView.buffer !== buf) {
      assertValidSnapshotBounds(buf, ptr);
      cachedView = new DataView(buf, ptr, EXPECTED_SNAPSHOT_SIZE);
      cachedLcdBytes = new Uint8Array(buf, ptr + 66, 32);
    }
    return { view: cachedView, lcdBytes: cachedLcdBytes };
  };

  ensureViews(exports.memory.buffer);

  return (): SimSnapshotView => {
    const { view, lcdBytes } = ensureViews(exports.memory.buffer);

    return {
      rccAhb2enr: view.getUint32(0, true),
      gpiocModer: view.getUint32(4, true),
      gpiocPupdr: view.getUint32(8, true),
      gpiocIdr: view.getUint32(12, true),
      gpioaModer: view.getUint32(16, true),
      gpioaOdr: view.getUint32(20, true),
      vTemp: view.getFloat32(24, true),
      vLight: view.getFloat32(28, true),
      vHumid: view.getFloat32(32, true),
      tempC: view.getFloat32(36, true),
      tempF: view.getFloat32(40, true),
      rh: view.getFloat32(44, true),
      delayRemainingMs: view.getUint32(48, true),
      delayPeriodMs: view.getUint32(52, true),
      sampleCount: view.getUint32(56, true),
      adc1Raw: [view.getUint16(60, true), view.getUint16(62, true), view.getUint16(64, true)],
      lcdBytes,
      started: view.getUint8(98),
      phase: view.getUint8(99),
      selector: view.getUint8(100),
      flags: view.getUint8(101),
      irqMode: view.getUint8(102),
      initDotIndex: view.getUint8(103),
      initLedStep: view.getUint8(104),
    };
  };
}

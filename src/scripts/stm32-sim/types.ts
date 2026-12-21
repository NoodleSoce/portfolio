export interface SimWasmExports {
  memory: WebAssembly.Memory;
  sim_reset: () => void;
  sim_set_sensors: (tempPhysC: number, lightV: number, rhPhysPct: number) => void;
  sim_set_buttons: (powerPressed: number, msbPressed: number, lsbPressed: number) => void;
  sim_set_irq_mode: (irqMode: number) => void;
  sim_step_ms: (dtMs: number) => void;
  sim_snapshot_ptr: () => number;
  sim_snapshot_size: () => number;
}

export interface SimSnapshotView {
  rccAhb2enr: number;
  gpiocModer: number;
  gpiocPupdr: number;
  gpiocIdr: number;
  gpioaModer: number;
  gpioaOdr: number;
  vTemp: number;
  vLight: number;
  vHumid: number;
  tempC: number;
  tempF: number;
  rh: number;
  delayRemainingMs: number;
  delayPeriodMs: number;
  sampleCount: number;
  adc1Raw: readonly [number, number, number];
  lcdBytes: Uint8Array;
  started: number;
  phase: number;
  selector: number;
  flags: number;
  irqMode: number;
  initDotIndex: number;
  initLedStep: number;
}

export interface PresetConfig {
  readonly id: string;
  readonly tempC: number;
  readonly rhPct: number;
  readonly lightV: number;
  readonly selector: 0 | 1 | 2 | 3;
  readonly replayStartup?: boolean;
}

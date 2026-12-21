import wasmUrl from "@assets/wasm/stm32_env_sim.wasm?url";

interface SimWasmExports {
  memory: WebAssembly.Memory;
  sim_reset: () => void;
  sim_set_sensors: (tempPhysC: number, lightV: number, rhPhysPct: number) => void;
  sim_set_buttons: (powerPressed: number, msbPressed: number, lsbPressed: number) => void;
  sim_set_irq_mode: (irqMode: number) => void;
  sim_step_ms: (dtMs: number) => void;
  sim_snapshot_ptr: () => number;
  sim_snapshot_size: () => number;
}

interface SimSnapshotView {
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

interface PresetConfig {
  readonly id: string;
  readonly tempC: number;
  readonly rhPct: number;
  readonly lightV: number;
  readonly selector: 0 | 1 | 2 | 3;
  readonly replayStartup?: boolean;
}

const EXPECTED_SNAPSHOT_SIZE = 108;
const EXPECTED_SNAPSHOT_ALIGN = 4;

const PHASE_OFF = 0;
const PHASE_INIT = 1;
const PHASE_ACTIVE = 2;

const PA4_BIT = 1 << 4;
const PA5_BIT = 1 << 5;
const PA6_BIT = 1 << 6;
const PA7_BIT = 1 << 7;
const PA9_BIT = 1 << 9;

const PC11_BIT = 1 << 11;
const PC12_BIT = 1 << 12;
const PC13_BIT = 1 << 13;

const FLAG_TEMP_LOW = 1 << 0;
const FLAG_TEMP_HIGH = 1 << 1;
const FLAG_TEMP_OUT = 1 << 2;
const FLAG_HUM_LOW = 1 << 3;
const FLAG_HUM_HIGH = 1 << 4;
const FLAG_HUM_OUT = 1 << 5;
const FLAG_IS_DARK = 1 << 6;
const FLAG_BUZZER_ON = 1 << 7;

const PRESETS: Readonly<Record<string, PresetConfig>> = {
  "startup-sweep": {
    id: "startup-sweep",
    tempC: 25.0,
    rhPct: 45.0,
    lightV: 2.0,
    selector: 0,
    replayStartup: true,
  },
  "normal-25c": {
    id: "normal-25c",
    tempC: 25.0,
    rhPct: 45.0,
    lightV: 2.0,
    selector: 0,
  },
  "rh-30-edge": {
    id: "rh-30-edge",
    tempC: 25.0,
    rhPct: 30.0,
    lightV: 2.0,
    selector: 1,
  },
  "rh-60-edge": {
    id: "rh-60-edge",
    tempC: 25.0,
    rhPct: 60.0,
    lightV: 2.0,
    selector: 1,
  },
  "dark-hot-light": {
    id: "dark-hot-light",
    tempC: 46.0,
    rhPct: 75.0,
    lightV: 3.29,
    selector: 2,
  },
  "hot-humid-f": {
    id: "hot-humid-f",
    tempC: 46.0,
    rhPct: 75.0,
    lightV: 2.0,
    selector: 3,
  },
};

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

async function instantiateSimWasm(): Promise<SimWasmExports> {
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

function createSnapshotReader(exports: SimWasmExports, ptr: number): () => SimSnapshotView {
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

function formatHex32(val: number): string {
  return `0x${(val >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;
}

function formatHex12(val: number): string {
  return `0x${(val & 0xfff).toString(16).toUpperCase().padStart(3, "0")}`;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function adcPreview(vIn: number): number {
  const clamped = clamp(vIn, 0.0, 3.3);
  const scaled = Math.floor((clamped / 3.3) * 4096.0);
  return clamp(scaled, 0, 4095);
}

class PiezoBuzzerAudio {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private enabled = false;
  private active = false;
  private suspendedByLifecycle = false;
  private toggleVersion = 0;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public async toggle(): Promise<boolean> {
    const version = this.toggleVersion + 1;
    this.toggleVersion = version;

    if (!this.enabled) {
      if (!this.ensureNodes() || !this.ctx) {
        this.enabled = false;
        this.suspendedByLifecycle = false;
        return false;
      }

      const ctx = this.ctx;
      try {
        if (ctx.state === "suspended") {
          await ctx.resume();
        }
        if (version !== this.toggleVersion) {
          return this.enabled;
        }
        if (this.ctx === ctx && ctx.state === "running") {
          this.enabled = true;
          this.suspendedByLifecycle = false;
        } else {
          this.enabled = false;
        }
      } catch {
        if (version !== this.toggleVersion) {
          return this.enabled;
        }
        this.enabled = false;
        this.suspendedByLifecycle = false;
      }
      this.syncGain();
      return this.enabled;
    }

    this.enabled = false;
    this.suspendedByLifecycle = false;
    this.syncGain();
    await this.suspendContext();
    return this.enabled;
  }

  public setActive(active: boolean): void {
    this.active = active;
    this.syncGain();
  }

  public silence(): void {
    if (this.gain && this.ctx && this.ctx.state !== "closed") {
      this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.008);
    }
  }

  public handleHidden(): void {
    this.silence();
    if (this.enabled) {
      this.suspendedByLifecycle = true;
    }
    void this.suspendContext();
  }

  public async handleVisible(): Promise<boolean> {
    if (!this.enabled || !this.suspendedByLifecycle) {
      return this.enabled;
    }
    if (!this.ctx || this.ctx.state === "closed") {
      this.enabled = false;
      this.suspendedByLifecycle = false;
      return false;
    }
    try {
      if (this.ctx.state === "suspended") {
        await this.ctx.resume();
      }
      if (this.ctx && this.ctx.state === "running") {
        this.suspendedByLifecycle = false;
        this.syncGain();
        return this.enabled;
      }
    } catch {
      // Fall through and mark muted if the browser denies resuming audio.
    }
    this.enabled = false;
    this.suspendedByLifecycle = false;
    this.syncGain();
    return false;
  }

  public dispose(): void {
    this.toggleVersion += 1;
    this.enabled = false;
    this.active = false;
    this.suspendedByLifecycle = false;
    this.resetNodes();
  }

  private async suspendContext(): Promise<void> {
    const ctx = this.ctx;
    if (ctx?.state !== "running") return;
    try {
      await ctx.suspend();
    } catch {
      // Ignore suspend failures during tab/page transitions.
    }
  }

  private resetNodes(): void {
    const osc = this.osc;
    const gain = this.gain;
    const ctx = this.ctx;
    this.osc = null;
    this.gain = null;
    this.ctx = null;

    if (gain && ctx && ctx.state !== "closed") {
      try {
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
      } catch {
        // Ignore gain ramp errors during teardown.
      }
    }
    try {
      osc?.stop();
    } catch {
      // Oscillator may already be stopped.
    }
    try {
      osc?.disconnect();
      gain?.disconnect();
    } catch {
      // Ignore disconnect errors during teardown.
    }
    if (ctx && ctx.state !== "closed") {
      void ctx.close().catch(() => {
        // Ignore close errors during teardown.
      });
    }
  }

  private ensureNodes(): boolean {
    if (this.ctx && this.ctx.state !== "closed") return true;
    this.resetNodes();
    const AudioCtx = window.AudioContext;
    if (typeof AudioCtx !== "function") return false;
    try {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = 2400;
      gain.gain.value = 0;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      this.ctx = ctx;
      this.osc = osc;
      this.gain = gain;
      return true;
    } catch {
      this.resetNodes();
      return false;
    }
  }

  private syncGain(): void {
    if (!this.gain || !this.ctx || this.ctx.state === "closed") return;
    const target = this.enabled && this.active && this.ctx.state === "running" ? 0.045 : 0;
    this.gain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.01);
  }
}

function queryEl<T extends Element>(root: HTMLElement, selector: string, ctor: new () => T): T {
  const el = root.querySelector(selector);
  if (!(el instanceof ctor)) {
    throw new Error(`STM32 Bench missing required element: ${selector}`);
  }
  return el;
}

function decodeLcdRow(bytes: Uint8Array, offset: number): string {
  let out = "";
  for (let i = 0; i < 16; i += 1) {
    const code = bytes[offset + i] ?? 0x20;
    out += code >= 0x20 && code <= 0x7e ? String.fromCharCode(code) : " ";
  }
  return out;
}

async function initBenchInstance(root: HTMLElement): Promise<void> {
  const statusBanner = queryEl(root, "[data-bench-status]", HTMLElement);
  const phaseBadge = queryEl(root, "[data-phase-badge]", HTMLElement);
  const sampleCountEl = queryEl(root, "[data-sample-count]", HTMLElement);
  const modeBadgeEl = queryEl(root, "[data-mode-badge]", HTMLElement);

  const lcdScreen = queryEl(root, "[data-lcd-screen]", HTMLElement);
  const lcdPowerEl = queryEl(root, "[data-lcd-power]", HTMLElement);
  const lcdSrEl = queryEl(root, "[data-lcd-sr]", HTMLElement);
  const lcdCells = Array.from(root.querySelectorAll<HTMLElement>("[data-lcd-cell]"));

  const ledEls = new Map<number, HTMLElement>();
  for (const el of root.querySelectorAll<HTMLElement>("[data-led-bit]")) {
    const bit = Number(el.dataset.ledBit);
    if (!Number.isNaN(bit)) {
      ledEls.set(bit, el);
    }
  }

  const buzzerCard = queryEl(root, "[data-buzzer-card]", HTMLElement);
  const buzzerStateEl = queryEl(root, "[data-buzzer-state]", HTMLElement);
  const buzzerPinEl = queryEl(root, "[data-buzzer-pin]", HTMLElement);
  const buzzerAudioBtn = queryEl(root, "[data-buzzer-audio-btn]", HTMLButtonElement);
  const buzzerAudioLabel = queryEl(root, "[data-buzzer-audio-label]", HTMLElement);

  const btnPower = queryEl(root, '[data-hw-btn="power"]', HTMLButtonElement);
  const btnMsb = queryEl(root, '[data-hw-btn="msb"]', HTMLButtonElement);
  const btnLsb = queryEl(root, '[data-hw-btn="lsb"]', HTMLButtonElement);

  const quickPickBtns = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-sel-pick]"));
  const timingModeBtns = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-irq-mode]"));
  const presetBtns = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-preset]"));

  const delayFillEl = queryEl(root, "[data-delay-fill]", HTMLElement);
  const delayTextEl = queryEl(root, "[data-delay-text]", HTMLElement);

  const tempSlider = queryEl(root, '[data-sensor="temp"]', HTMLInputElement);
  const humidSlider = queryEl(root, '[data-sensor="humid"]', HTMLInputElement);
  const lightSlider = queryEl(root, '[data-sensor="light"]', HTMLInputElement);

  const tempReadout = queryEl(root, '[data-sensor-val="temp"]', HTMLElement);
  const tempMeta = queryEl(root, '[data-sensor-meta="temp"]', HTMLElement);
  const humidReadout = queryEl(root, '[data-sensor-val="humid"]', HTMLElement);
  const humidMeta = queryEl(root, '[data-sensor-meta="humid"]', HTMLElement);
  const lightReadout = queryEl(root, '[data-sensor-val="light"]', HTMLElement);
  const lightMeta = queryEl(root, '[data-sensor-meta="light"]', HTMLElement);

  const regRccEl = queryEl(root, '[data-reg="rcc"]', HTMLElement);
  const regGpioaModerEl = queryEl(root, '[data-reg="gpioa-moder"]', HTMLElement);
  const regGpiocModerEl = queryEl(root, '[data-reg="gpioc-moder"]', HTMLElement);
  const regGpioaOdrEl = queryEl(root, '[data-reg="gpioa-odr"]', HTMLElement);
  const regGpiocIdrEl = queryEl(root, '[data-reg="gpioc-idr"]', HTMLElement);
  const adcCh1El = queryEl(root, '[data-adc="ch1"]', HTMLElement);
  const adcCh2El = queryEl(root, '[data-adc="ch2"]', HTMLElement);
  const adcCh3El = queryEl(root, '[data-adc="ch3"]', HTMLElement);

  const odrBitEls = new Map<number, HTMLElement>();
  for (const el of root.querySelectorAll<HTMLElement>("[data-odr-bit]")) {
    const bit = Number(el.dataset.odrBit);
    if (!Number.isNaN(bit)) {
      odrBitEls.set(bit, el);
    }
  }

  const idrBitEls = new Map<number, HTMLElement>();
  for (const el of root.querySelectorAll<HTMLElement>("[data-idr-bit]")) {
    const bit = Number(el.dataset.idrBit);
    if (!Number.isNaN(bit)) {
      idrBitEls.set(bit, el);
    }
  }

  const flagEls = new Map<string, HTMLElement>();
  for (const el of root.querySelectorAll<HTMLElement>("[data-flag]")) {
    const key = el.dataset.flag;
    if (key) {
      flagEls.set(key, el);
    }
  }

  let wasm: SimWasmExports;
  let readSnapshot: () => SimSnapshotView;
  try {
    wasm = await instantiateSimWasm();
    const snapshotPtr = wasm.sim_snapshot_ptr() >>> 0;
    readSnapshot = createSnapshotReader(wasm, snapshotPtr);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to initialize WASM module.";
    statusBanner.textContent = `WASM ERROR // ${message}`;
    statusBanner.dataset.state = "error";
    return;
  }

  const buzzerAudio = new PiezoBuzzerAudio();
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;
  root.dataset.reducedMotion = String(reducedMotion);

  const ARIA_LIVE_THROTTLE_MS = 400;
  const INIT_SETTLE_MS = 2800;

  // Physical input state (sliders & active-low push buttons)
  let tempPhysC = 25.0;
  let rhPhysPct = 45.0;
  let lightV = 2.0;
  let powerPressed = true;
  let msbPressed = false;
  let lsbPressed = false;
  let irqMode = false;
  let activePresetId: string | null = reducedMotion ? "normal-25c" : "startup-sweep";

  const prevLcd = new Uint8Array(32);
  prevLcd.fill(0xff);
  let lastSrLcd = "";
  let lastSrUpdateMs = Number.NEGATIVE_INFINITY;
  let pendingSrSummary: string | null = null;
  let pendingSrTimerId: number | null = null;

  function syncBuzzerButton(enabled: boolean): void {
    buzzerAudioBtn.setAttribute("aria-pressed", String(enabled));
    buzzerAudioBtn.dataset.enabled = String(enabled);
    buzzerAudioLabel.textContent = enabled ? "Buzzer Audio: ON" : "Buzzer Audio: Muted";
  }

  function flushSrSummary(summary: string, nowMs: number): void {
    if (pendingSrTimerId !== null) {
      window.clearTimeout(pendingSrTimerId);
      pendingSrTimerId = null;
    }
    pendingSrSummary = null;
    if (summary !== lastSrLcd) {
      lastSrLcd = summary;
      lastSrUpdateMs = nowMs;
      lcdSrEl.textContent = summary;
    }
  }

  function scheduleSrSummary(summary: string): void {
    if (summary === lastSrLcd) {
      pendingSrSummary = null;
      if (pendingSrTimerId !== null) {
        window.clearTimeout(pendingSrTimerId);
        pendingSrTimerId = null;
      }
      return;
    }

    const nowMs = performance.now();
    const elapsed = nowMs - lastSrUpdateMs;
    if (elapsed >= ARIA_LIVE_THROTTLE_MS) {
      flushSrSummary(summary, nowMs);
      return;
    }

    pendingSrSummary = summary;
    if (pendingSrTimerId === null) {
      const waitMs = Math.max(0, ARIA_LIVE_THROTTLE_MS - elapsed);
      pendingSrTimerId = window.setTimeout(() => {
        pendingSrTimerId = null;
        if (pendingSrSummary !== null) {
          flushSrSummary(pendingSrSummary, performance.now());
        }
      }, waitMs);
    }
  }

  function settleToSteadyState(stepSample = false): void {
    if (!powerPressed) {
      wasm.sim_step_ms(0);
      return;
    }
    const snap = readSnapshot();
    if (snap.phase === PHASE_OFF || snap.phase === PHASE_INIT) {
      wasm.sim_step_ms(INIT_SETTLE_MS);
    } else if (stepSample) {
      wasm.sim_step_ms(irqMode ? 16 : 500);
    }
  }

  function updateSensorReadouts(): void {
    const vTempIn = clamp(0.5 + 0.01 * tempPhysC, 0.0, 3.3);
    const rawTemp = adcPreview(vTempIn);
    tempReadout.textContent = `${tempPhysC.toFixed(1)} °C`;
    tempMeta.textContent = `V_out ${vTempIn.toFixed(3)} V · ADC ${rawTemp}`;

    const vHumidIn = clamp(3.3 * (0.00636 * rhPhysPct + 0.1515), 0.0, 3.3);
    const rawHumid = adcPreview(vHumidIn);
    humidReadout.textContent = `${rhPhysPct.toFixed(1)} %RH`;
    humidMeta.textContent = `V_out ${vHumidIn.toFixed(3)} V · ADC ${rawHumid}`;

    const rawLight = adcPreview(lightV);
    const lightLabel = lightV > 3.0 ? "Dark" : "Bright";
    lightReadout.textContent = `${lightV.toFixed(2)} V (${lightLabel})`;
    lightMeta.textContent = `Inverted 1 kΩ · ADC ${rawLight}`;
  }

  function updateButtonControls(): void {
    const updateHwBtn = (btn: HTMLButtonElement, pressed: boolean): void => {
      btn.setAttribute("aria-pressed", String(pressed));
      btn.dataset.pressed = String(pressed);
      const levelEl = btn.querySelector<HTMLElement>("[data-pin-level]");
      if (levelEl) {
        levelEl.textContent = pressed ? "LOW 0 · PRESSED" : "HIGH 1 · RELEASED";
      }
    };

    updateHwBtn(btnPower, powerPressed);
    updateHwBtn(btnMsb, msbPressed);
    updateHwBtn(btnLsb, lsbPressed);

    const sel = (msbPressed ? 2 : 0) | (lsbPressed ? 1 : 0);
    for (const pick of quickPickBtns) {
      const targetSel = Number(pick.dataset.selPick);
      const selected = targetSel === sel;
      pick.setAttribute("aria-pressed", String(selected));
      pick.dataset.active = String(selected);
    }

    for (const modeBtn of timingModeBtns) {
      const isIrqBtn = modeBtn.dataset.irqMode === "1";
      const active = isIrqBtn === irqMode;
      modeBtn.setAttribute("aria-pressed", String(active));
      modeBtn.dataset.active = String(active);
    }

    for (const pBtn of presetBtns) {
      const isCurrent = pBtn.dataset.preset === activePresetId;
      pBtn.dataset.active = String(isCurrent);
    }
  }

  function pushInputsToWasm(): void {
    wasm.sim_set_sensors(tempPhysC, lightV, rhPhysPct);
    wasm.sim_set_buttons(powerPressed ? 1 : 0, msbPressed ? 1 : 0, lsbPressed ? 1 : 0);
    wasm.sim_set_irq_mode(irqMode ? 1 : 0);
  }

  function renderSnapshot(snap: SimSnapshotView): void {
    const isPowered = snap.phase !== PHASE_OFF;
    const isInit = snap.phase === PHASE_INIT;
    const isActive = snap.phase === PHASE_ACTIVE;

    // Header telemetry badges
    phaseBadge.textContent = isInit ? "INIT (2.8s)" : isActive ? "ACTIVE" : "OFF";
    phaseBadge.dataset.phase = isInit ? "init" : isActive ? "active" : "off";
    sampleCountEl.textContent = `SAMPLES ${String(snap.sampleCount).padStart(4, "0")}`;
    modeBadgeEl.textContent = snap.irqMode === 1 ? "16ms POLL · SIM TIMER" : "DELAY(500) · 500ms";

    // LCD 16x2 character matrix
    lcdScreen.dataset.powered = String(isPowered);
    lcdPowerEl.textContent = isPowered ? "VDD 5V · ON" : "VDD · STANDBY";

    for (let i = 0; i < 32; i += 1) {
      const byte = snap.lcdBytes[i] ?? 0x20;
      if (byte !== prevLcd[i]) {
        prevLcd[i] = byte;
        const cell = lcdCells[i];
        if (cell) {
          cell.textContent = byte >= 0x20 && byte <= 0x7e ? String.fromCharCode(byte) : " ";
        }
      }
    }

    const row0 = decodeLcdRow(snap.lcdBytes, 0);
    const row1 = decodeLcdRow(snap.lcdBytes, 16);
    lcdScreen.dataset.row0 = row0.trimEnd();
    lcdScreen.dataset.row1 = row1.trimEnd();
    const srSummary = !isPowered
      ? "LCD powered off"
      : isInit
        ? "LCD initializing"
        : `LCD Row 1: ${row0.trimEnd()} | Row 2: ${row1.trimEnd()}`;
    scheduleSrSummary(srSummary);

    // 4-LED Output Bank (PA4..PA7)
    const ledBits: readonly [number, number][] = [
      [4, PA4_BIT],
      [5, PA5_BIT],
      [6, PA6_BIT],
      [7, PA7_BIT],
    ];
    for (const [bit, mask] of ledBits) {
      const el = ledEls.get(bit);
      if (!el) continue;
      const lit = (snap.gpioaOdr & mask) !== 0;
      el.dataset.lit = String(lit);
      const stateNode = el.querySelector<HTMLElement>("[data-led-state]");
      if (stateNode) {
        stateNode.textContent = lit ? "ON" : "OFF";
      }
    }

    // Piezo Buzzer (PA9 -> 2N2222 Q1 -> 5V)
    const buzzerOn = (snap.gpioaOdr & PA9_BIT) !== 0;
    buzzerCard.dataset.active = String(buzzerOn);
    buzzerStateEl.textContent = buzzerOn ? "ACTIVE · 2.4 kHz" : "SILENT";
    buzzerPinEl.textContent = buzzerOn ? "PA9=1 · Q1 SAT" : "PA9=0 · Q1 CUTOFF";
    buzzerAudio.setActive(buzzerOn);

    // Loop countdown bar
    const period = Math.max(1, snap.delayPeriodMs);
    const ratio = isPowered ? clamp(snap.delayRemainingMs / period, 0, 1) : 0;
    delayFillEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
    delayFillEl.dataset.phase = isInit ? "init" : isActive ? "active" : "off";
    if (isInit) {
      const doneSteps = snap.initDotIndex * 7 + snap.initLedStep + 1;
      delayTextEl.textContent = `INIT STEP ${Math.min(doneSteps, 28)}/28 · ${snap.delayRemainingMs} ms`;
    } else if (isActive) {
      const label = snap.irqMode === 1 ? "16 ms poll (sim timer)" : "Delay(500)";
      delayTextEl.textContent = `${label} · ${String(snap.delayRemainingMs).padStart(3, "0")} / ${period} ms`;
    } else {
      delayTextEl.textContent = `IDLE POLL · ${period} ms`;
    }

    // Register & Bus Inspector
    regRccEl.textContent = formatHex32(snap.rccAhb2enr);
    regGpioaModerEl.textContent = formatHex32(snap.gpioaModer);
    regGpiocModerEl.textContent = `${formatHex32(snap.gpiocModer)} / ${formatHex32(snap.gpiocPupdr)}`;
    regGpioaOdrEl.textContent = formatHex32(snap.gpioaOdr);
    regGpiocIdrEl.textContent = formatHex32(snap.gpiocIdr);

    const odrPins = [4, 5, 6, 7, 9];
    for (const bit of odrPins) {
      const pill = odrBitEls.get(bit);
      if (!pill) continue;
      const high = (snap.gpioaOdr & (1 << bit)) !== 0;
      pill.dataset.high = String(high);
      pill.textContent = `PA${bit}:${high ? "1" : "0"}`;
    }

    const idrPins: readonly [number, number][] = [
      [11, PC11_BIT],
      [12, PC12_BIT],
      [13, PC13_BIT],
    ];
    for (const [bit, mask] of idrPins) {
      const pill = idrBitEls.get(bit);
      if (!pill) continue;
      const high = (snap.gpiocIdr & mask) !== 0;
      pill.dataset.pressed = String(!high);
      pill.textContent = `PC${bit}:${high ? "1" : "0"}`;
    }

    adcCh1El.textContent = `${formatHex12(snap.adc1Raw[0])} (${String(snap.adc1Raw[0]).padStart(4, "0")}) · ${snap.vTemp.toFixed(3)}V · ${snap.tempC.toFixed(2)}°C`;
    adcCh2El.textContent = `${formatHex12(snap.adc1Raw[1])} (${String(snap.adc1Raw[1]).padStart(4, "0")}) · ${snap.vLight.toFixed(3)}V`;
    adcCh3El.textContent = `${formatHex12(snap.adc1Raw[2])} (${String(snap.adc1Raw[2]).padStart(4, "0")}) · ${snap.vHumid.toFixed(3)}V · ${snap.rh.toFixed(2)}%`;

    const setFlag = (key: string, value: string, active: boolean): void => {
      const el = flagEls.get(key);
      if (!el) return;
      el.textContent = `${key}=${value}`;
      el.dataset.active = String(active);
    };

    const selBin = snap.selector.toString(2).padStart(2, "0");
    setFlag("started", String(snap.started), snap.started === 1);
    setFlag("selector", selBin, isActive);
    setFlag(
      "temp_low",
      (snap.flags & FLAG_TEMP_LOW) !== 0 ? "1" : "0",
      (snap.flags & FLAG_TEMP_LOW) !== 0,
    );
    setFlag(
      "temp_high",
      (snap.flags & FLAG_TEMP_HIGH) !== 0 ? "1" : "0",
      (snap.flags & FLAG_TEMP_HIGH) !== 0,
    );
    setFlag(
      "temp_out",
      (snap.flags & FLAG_TEMP_OUT) !== 0 ? "1" : "0",
      (snap.flags & FLAG_TEMP_OUT) !== 0,
    );
    setFlag(
      "hum_low",
      (snap.flags & FLAG_HUM_LOW) !== 0 ? "1" : "0",
      (snap.flags & FLAG_HUM_LOW) !== 0,
    );
    setFlag(
      "hum_high",
      (snap.flags & FLAG_HUM_HIGH) !== 0 ? "1" : "0",
      (snap.flags & FLAG_HUM_HIGH) !== 0,
    );
    setFlag(
      "hum_out",
      (snap.flags & FLAG_HUM_OUT) !== 0 ? "1" : "0",
      (snap.flags & FLAG_HUM_OUT) !== 0,
    );
    setFlag(
      "is_dark",
      (snap.flags & FLAG_IS_DARK) !== 0 ? "1" : "0",
      (snap.flags & FLAG_IS_DARK) !== 0,
    );
    setFlag(
      "buzzer_on",
      (snap.flags & FLAG_BUZZER_ON) !== 0 ? "1" : "0",
      (snap.flags & FLAG_BUZZER_ON) !== 0,
    );
  }

  function applyPreset(presetId: string): void {
    const preset = PRESETS[presetId];
    if (!preset) return;

    activePresetId = preset.id;
    tempPhysC = preset.tempC;
    rhPhysPct = preset.rhPct;
    lightV = preset.lightV;
    tempSlider.value = String(tempPhysC);
    humidSlider.value = String(rhPhysPct);
    lightSlider.value = lightV.toFixed(2);

    powerPressed = true;
    msbPressed = (preset.selector & 0b10) !== 0;
    lsbPressed = (preset.selector & 0b01) !== 0;

    updateSensorReadouts();
    updateButtonControls();

    if (preset.replayStartup && !reducedMotion) {
      // Cycle power OFF -> ON so the full 2800 ms startup animation replays live.
      wasm.sim_set_buttons(0, msbPressed ? 1 : 0, lsbPressed ? 1 : 0);
      wasm.sim_step_ms(500);
      pushInputsToWasm();
      wasm.sim_step_ms(0);
    } else {
      pushInputsToWasm();
      const snapBefore = readSnapshot();
      if (snapBefore.phase === PHASE_OFF || snapBefore.phase === PHASE_INIT) {
        wasm.sim_step_ms(INIT_SETTLE_MS);
      } else {
        wasm.sim_step_ms(500);
      }
    }

    renderSnapshot(readSnapshot());
  }

  // Wire controls
  btnPower.addEventListener("click", () => {
    activePresetId = null;
    powerPressed = !powerPressed;
    pushInputsToWasm();
    updateButtonControls();
    // Reflect immediate GPIOC->IDR change (and OFF->INIT or INIT abort immediately)
    wasm.sim_step_ms(0);
    if (reducedMotion && powerPressed) {
      settleToSteadyState(false);
    }
    renderSnapshot(readSnapshot());
  });

  btnMsb.addEventListener("click", () => {
    activePresetId = null;
    msbPressed = !msbPressed;
    pushInputsToWasm();
    updateButtonControls();
    if (reducedMotion) {
      settleToSteadyState(true);
    }
    renderSnapshot(readSnapshot());
  });

  btnLsb.addEventListener("click", () => {
    activePresetId = null;
    lsbPressed = !lsbPressed;
    pushInputsToWasm();
    updateButtonControls();
    if (reducedMotion) {
      settleToSteadyState(true);
    }
    renderSnapshot(readSnapshot());
  });

  for (const pick of quickPickBtns) {
    pick.addEventListener("click", () => {
      const val = Number(pick.dataset.selPick);
      if (Number.isNaN(val) || val < 0 || val > 3) return;
      activePresetId = null;
      msbPressed = (val & 0b10) !== 0;
      lsbPressed = (val & 0b01) !== 0;
      pushInputsToWasm();
      updateButtonControls();
      if (reducedMotion) {
        settleToSteadyState(true);
      }
      renderSnapshot(readSnapshot());
    });
  }

  for (const modeBtn of timingModeBtns) {
    modeBtn.addEventListener("click", () => {
      irqMode = modeBtn.dataset.irqMode === "1";
      pushInputsToWasm();
      updateButtonControls();
      if (reducedMotion) {
        settleToSteadyState(true);
      }
      renderSnapshot(readSnapshot());
    });
  }

  for (const pBtn of presetBtns) {
    pBtn.addEventListener("click", () => {
      const presetId = pBtn.dataset.preset;
      if (presetId) {
        applyPreset(presetId);
      }
    });
  }

  tempSlider.addEventListener("input", () => {
    activePresetId = null;
    tempPhysC = Number(tempSlider.value);
    pushInputsToWasm();
    updateSensorReadouts();
    updateButtonControls();
    if (reducedMotion) {
      settleToSteadyState(true);
      renderSnapshot(readSnapshot());
    }
  });

  humidSlider.addEventListener("input", () => {
    activePresetId = null;
    rhPhysPct = Number(humidSlider.value);
    pushInputsToWasm();
    updateSensorReadouts();
    updateButtonControls();
    if (reducedMotion) {
      settleToSteadyState(true);
      renderSnapshot(readSnapshot());
    }
  });

  lightSlider.addEventListener("input", () => {
    activePresetId = null;
    lightV = Number(lightSlider.value);
    pushInputsToWasm();
    updateSensorReadouts();
    updateButtonControls();
    if (reducedMotion) {
      settleToSteadyState(true);
      renderSnapshot(readSnapshot());
    }
  });

  buzzerAudioBtn.addEventListener("click", () => {
    void buzzerAudio.toggle().then((enabled) => {
      syncBuzzerButton(enabled);
    });
  });

  // Initial state: live startup animation under normal motion, steady state under reduced motion
  wasm.sim_reset();
  pushInputsToWasm();
  wasm.sim_step_ms(0);
  if (reducedMotion) {
    settleToSteadyState(false);
  }
  updateSensorReadouts();
  updateButtonControls();
  renderSnapshot(readSnapshot());

  statusBanner.textContent = "WASM READY · BEHAVIORAL MODEL";
  statusBanner.dataset.state = "ready";

  // Visibility-aware requestAnimationFrame loop (pauses off-screen, hidden tabs, and reduced motion)
  let isVisible = true;
  let rafId: number | null = null;
  let lastFrameMs: number | null = null;
  let carryMs = 0;

  function stopLoop(): void {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameMs = null;
    buzzerAudio.silence();
  }

  function tick(nowMs: number): void {
    rafId = null;
    if (reducedMotion || !isVisible || document.hidden) {
      lastFrameMs = null;
      buzzerAudio.silence();
      return;
    }

    if (lastFrameMs !== null) {
      const elapsed = Math.min(Math.max(0, nowMs - lastFrameMs), 100);
      carryMs += elapsed;
      const wholeMs = Math.floor(carryMs);
      if (wholeMs > 0) {
        carryMs -= wholeMs;
        wasm.sim_step_ms(wholeMs);
        renderSnapshot(readSnapshot());
      }
    }
    lastFrameMs = nowMs;
    rafId = window.requestAnimationFrame(tick);
  }

  function ensureLoop(): void {
    if (reducedMotion) {
      stopLoop();
      return;
    }
    if (isVisible && !document.hidden && rafId === null) {
      lastFrameMs = null;
      rafId = window.requestAnimationFrame(tick);
    }
  }

  let observer: IntersectionObserver | null = null;
  if (typeof IntersectionObserver === "function") {
    observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        isVisible = entry.isIntersecting;
        if (isVisible && !document.hidden && !reducedMotion) {
          ensureLoop();
        } else {
          stopLoop();
        }
      },
      { threshold: 0.05 },
    );
    observer.observe(root);
  }

  const handleVisibilityChange = (): void => {
    if (document.hidden) {
      stopLoop();
      buzzerAudio.handleHidden();
    } else {
      void buzzerAudio.handleVisible().then((enabled) => {
        syncBuzzerButton(enabled);
      });
      ensureLoop();
    }
  };

  const handleMotionChange = (event: MediaQueryListEvent): void => {
    reducedMotion = event.matches;
    root.dataset.reducedMotion = String(reducedMotion);
    if (reducedMotion) {
      stopLoop();
      if (powerPressed) {
        settleToSteadyState(false);
        renderSnapshot(readSnapshot());
      }
    } else {
      ensureLoop();
    }
  };

  const handlePageShow = (event: PageTransitionEvent): void => {
    if (event.persisted && !document.hidden) {
      void buzzerAudio.handleVisible().then((enabled) => {
        syncBuzzerButton(enabled);
      });
      ensureLoop();
    }
  };

  const teardown = (): void => {
    stopLoop();
    if (pendingSrTimerId !== null) {
      window.clearTimeout(pendingSrTimerId);
      pendingSrTimerId = null;
    }
    pendingSrSummary = null;
    observer?.disconnect();
    observer = null;
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    motionQuery.removeEventListener("change", handleMotionChange);
    window.removeEventListener("pagehide", handlePageHide);
    window.removeEventListener("pageshow", handlePageShow);
    buzzerAudio.dispose();
    syncBuzzerButton(false);
  };

  const handlePageHide = (event: PageTransitionEvent): void => {
    stopLoop();
    if (event.persisted) {
      buzzerAudio.handleHidden();
    } else {
      teardown();
    }
  };

  document.addEventListener("visibilitychange", handleVisibilityChange);
  motionQuery.addEventListener("change", handleMotionChange);
  window.addEventListener("pagehide", handlePageHide);
  window.addEventListener("pageshow", handlePageShow);

  ensureLoop();
}

export function mountStm32Benches(): void {
  const roots = document.querySelectorAll<HTMLElement>("[data-stm32-bench]");
  for (const root of roots) {
    if (root.dataset.mounted === "true") continue;
    root.dataset.mounted = "true";
    void initBenchInstance(root);
  }
}

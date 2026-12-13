export type BenchMode = "adc" | "bus" | "net";

interface BenchPalette {
  readonly screen: string;
  readonly grid: string;
  readonly phosphor: string;
  readonly trigger: string;
  readonly ink: string;
  readonly fontMono: string;
}

interface ProbePulse {
  readonly originX: number;
  readonly startTime: number;
  readonly amplitude: number;
}

interface NetNode {
  readonly id: string;
  readonly role: string;
  readonly nx: number;
  readonly ny: number;
  readonly outEdges: readonly number[];
}

interface NetEdge {
  readonly from: number;
  readonly to: number;
  readonly style: "direct" | "top-rail" | "bottom-rail" | "vertical";
}

interface NetPacket {
  edgeIndex: number;
  progress: number;
  readonly speed: number;
  readonly kind: "data" | "probe";
  readonly hopsRemaining: number;
  readonly tag: string;
}

interface Point2D {
  readonly x: number;
  readonly y: number;
}

interface TelemetryValues {
  readonly clk: string;
  readonly ch1: string;
  readonly trig: string;
  readonly dt: string;
}

const VALID_MODES: readonly BenchMode[] = ["adc", "bus", "net"];

const MODE_META: Record<
  BenchMode,
  {
    readonly badge: string;
    readonly ariaLabel: string;
    readonly summary: string;
  }
> = {
  adc: {
    badge: "ADC/PWM",
    ariaLabel:
      "Interactive oscilloscope showing STM32 12-bit analog sensor waveform with quantized sample-and-hold window and synchronized PWM trigger pulse train",
    summary:
      "STM32 ADC/PWM mode: 12-bit analog sensor trace on CH1 with a quantized sample-and-hold capture window and comparator-synchronized PWM trigger pulse train on CH2.",
  },
  bus: {
    badge: "4-CH BUS",
    ariaLabel:
      "Interactive 4-channel logic analyzer timing diagram showing synchronous CLK, CS_N, MOSI with decoded hex frames, and IRQ interrupt pulses",
    summary:
      "4-channel logic bus mode: synchronous CLK, active-low CS_N, MOSI serial data with decoded hex byte markers, and IRQ strobe channel with clock-edge crosshair snapping.",
  },
  net: {
    badge: "PACKET",
    ariaLabel:
      "Interactive PCB-trace packet routing graph with 6 hardware nodes (PHY0, DMA, MAC, CPU, FIFO, ETH1) showing hop-by-hop signal pulse propagation",
    summary:
      "Network packet routing mode: 6-node PCB trace graph (PHY0, DMA, MAC, CPU, FIFO, ETH1) with Manhattan and 45-degree chamfered traces propagating live packet pulses.",
  },
};

const SPI_FRAMES: readonly number[] = [0x3a, 0x8f, 0xc4, 0x52, 0xe1, 0x0d, 0x7b, 0xa6];

const NET_NODES: readonly NetNode[] = [
  { id: "PHY0", role: "RX", nx: 0.13, ny: 0.28, outEdges: [0, 7] },
  { id: "DMA", role: "RING", nx: 0.13, ny: 0.7, outEdges: [1] },
  { id: "MAC", role: "L2", nx: 0.38, ny: 0.49, outEdges: [2, 3] },
  { id: "CPU", role: "M4", nx: 0.64, ny: 0.28, outEdges: [4, 5] },
  { id: "FIFO", role: "TXQ", nx: 0.64, ny: 0.7, outEdges: [6] },
  { id: "ETH1", role: "TX", nx: 0.87, ny: 0.49, outEdges: [8] },
];

const NET_EDGES: readonly NetEdge[] = [
  { from: 0, to: 2, style: "direct" }, // 0: PHY0 -> MAC
  { from: 1, to: 2, style: "direct" }, // 1: DMA -> MAC
  { from: 2, to: 3, style: "direct" }, // 2: MAC -> CPU
  { from: 2, to: 4, style: "direct" }, // 3: MAC -> FIFO
  { from: 3, to: 4, style: "vertical" }, // 4: CPU -> FIFO
  { from: 3, to: 5, style: "direct" }, // 5: CPU -> ETH1
  { from: 4, to: 5, style: "direct" }, // 6: FIFO -> ETH1
  { from: 0, to: 3, style: "top-rail" }, // 7: PHY0 -> CPU bypass
  { from: 5, to: 1, style: "bottom-rail" }, // 8: ETH1 -> DMA ACK return
];

const PACKET_TAGS: readonly string[] = ["0x4E", "0xA2", "0x7C", "0x19", "0xF0", "0x63"];

function isBenchMode(value: unknown): value is BenchMode {
  return typeof value === "string" && (VALID_MODES as readonly string[]).includes(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function snapHalf(coord: number): number {
  return Math.round(coord) + 0.5;
}

function formatHexByte(value: number): string {
  return `0x${(value & 0xff).toString(16).toUpperCase().padStart(2, "0")}`;
}

function formatHex12(value: number): string {
  return `0x${(value & 0xfff).toString(16).toUpperCase().padStart(3, "0")}`;
}

function readPalette(rootEl: HTMLElement): BenchPalette {
  const rootStyle = getComputedStyle(rootEl);
  const docStyle = getComputedStyle(document.documentElement);
  const readVar = (name: string): string => {
    const local = rootStyle.getPropertyValue(name).trim();
    if (local.length > 0) return local;
    return docStyle.getPropertyValue(name).trim();
  };

  const fontMono = readVar("--font-mono") || "ui-monospace, monospace";
  const probeEl = rootEl.querySelector("[data-bench-palette-probe]");
  if (probeEl instanceof HTMLElement) {
    const probeStyle = getComputedStyle(probeEl);
    return {
      screen: probeStyle.backgroundColor,
      grid: probeStyle.borderTopColor,
      phosphor: probeStyle.outlineColor,
      trigger: probeStyle.textDecorationColor,
      ink: probeStyle.color,
      fontMono,
    };
  }

  return {
    screen: readVar("--bench-screen"),
    grid: readVar("--bench-grid"),
    phosphor: readVar("--bench-phosphor"),
    trigger: readVar("--bench-trigger"),
    ink: readVar("--bench-ink"),
    fontMono,
  };
}

function buildEdgePath(edge: NetEdge, width: number, height: number): readonly Point2D[] {
  const fromNode = NET_NODES[edge.from];
  const toNode = NET_NODES[edge.to];
  if (!fromNode || !toNode) return [];

  const padX = Math.max(12, Math.min(20, width * 0.03));
  const padY = Math.max(22, Math.min(28, height * 0.1));
  const plotW = Math.max(1, width - padX * 2);
  const plotH = Math.max(1, height - padY * 2);

  const ax = padX + fromNode.nx * plotW;
  const ay = padY + fromNode.ny * plotH;
  const bx = padX + toNode.nx * plotW;
  const by = padY + toNode.ny * plotH;

  if (edge.style === "vertical") {
    return [
      { x: ax, y: ay },
      { x: bx, y: by },
    ];
  }

  if (edge.style === "top-rail") {
    const railY = Math.max(padY + 6, Math.min(ay, by) - plotH * 0.16);
    const chamfer = Math.min(18, Math.abs(ay - railY));
    return [
      { x: ax, y: ay },
      { x: ax + chamfer, y: railY },
      { x: bx - chamfer, y: railY },
      { x: bx, y: by },
    ];
  }

  if (edge.style === "bottom-rail") {
    const railY = Math.min(height - 12, Math.max(ay, by) + plotH * 0.22);
    const chamfer = Math.min(16, Math.abs(railY - Math.max(ay, by)));
    return [
      { x: ax, y: ay },
      { x: ax, y: railY - chamfer },
      { x: ax - chamfer, y: railY },
      { x: bx + chamfer, y: railY },
      { x: bx, y: railY - chamfer },
      { x: bx, y: by },
    ];
  }

  // Standard Manhattan + 45-degree chamfered PCB trace
  const dy = by - ay;
  const dx = bx - ax;
  const absDy = Math.abs(dy);
  const midX = ax + dx * 0.5;
  const halfChamfer = Math.min(absDy * 0.5, Math.abs(dx) * 0.28);
  const x1 = midX - halfChamfer;
  const x2 = midX + halfChamfer;

  return [
    { x: ax, y: ay },
    { x: x1, y: ay },
    { x: x2, y: by },
    { x: bx, y: by },
  ];
}

function measurePolyline(points: readonly Point2D[]): {
  readonly total: number;
  readonly lengths: readonly number[];
} {
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const p0 = points[i - 1];
    const p1 = points[i];
    if (!p0 || !p1) continue;
    const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    lengths.push(len);
    total += len;
  }
  return { total, lengths };
}

function samplePolyline(
  points: readonly Point2D[],
  lengths: readonly number[],
  total: number,
  t: number,
): Point2D {
  const first = points[0];
  if (!first) return { x: 0, y: 0 };
  if (points.length < 2 || total <= 0) return first;

  const targetDist = clamp(t, 0, 1) * total;
  let accum = 0;
  for (let i = 0; i < lengths.length; i += 1) {
    const segLen = lengths[i] ?? 0;
    const p0 = points[i];
    const p1 = points[i + 1];
    if (!p0 || !p1) continue;
    if (accum + segLen >= targetDist || i === lengths.length - 1) {
      const localT = segLen > 0 ? clamp((targetDist - accum) / segLen, 0, 1) : 0;
      return {
        x: p0.x + (p1.x - p0.x) * localT,
        y: p0.y + (p1.y - p0.y) * localT,
      };
    }
    accum += segLen;
  }
  return points[points.length - 1] ?? first;
}

class LiveBenchController {
  private readonly rootEl: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly modeButtons: readonly HTMLButtonElement[];
  private readonly modeIndicatorEl: HTMLElement | null;
  private readonly srSummaryEl: HTMLElement | null;
  private readonly telemetryEls: {
    readonly clk: HTMLElement | null;
    readonly ch1: HTMLElement | null;
    readonly trig: HTMLElement | null;
    readonly dt: HTMLElement | null;
  };

  private palette: BenchPalette;
  private mode: BenchMode = "adc";
  private cssWidth = 600;
  private cssHeight = 260;
  private dpr = 1;

  private simTime = 0;
  private lastFrameTs: number | null = null;
  private rafId: number | null = null;
  private isIntersecting = true;
  private isVisible = true;
  private prefersReducedMotion = false;

  private pointerActive = false;
  private probeNormX = 0.42;
  private probeNormY = 0.5;
  private autoSweepX = 0.42;
  private lastHoverPulseTime = -1;
  private pulses: ProbePulse[] = [];

  private busIrqPulseCycles: number[] = [];
  private netPackets: NetPacket[] = [];
  private netNodeFlash: number[] = NET_NODES.map(() => 0);
  private netNodeRoundRobin: number[] = NET_NODES.map(() => 0);
  private netLastSpawnTime = 0;
  private netHoveredNodeIdx = -1;
  private netTagCounter = 0;

  private lastTelemetryTime = -1;
  private cachedAdcReadout: { readonly voltage: string; readonly hex: string } | null = null;

  constructor(rootEl: HTMLElement, canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
    this.rootEl = rootEl;
    this.canvas = canvas;
    this.ctx = ctx;

    const buttons: HTMLButtonElement[] = [];
    for (const el of rootEl.querySelectorAll("[data-bench-mode]")) {
      if (el instanceof HTMLButtonElement) {
        buttons.push(el);
      }
    }
    this.modeButtons = buttons;

    const indicator = rootEl.querySelector("[data-bench-indicator]");
    this.modeIndicatorEl = indicator instanceof HTMLElement ? indicator : null;

    const srSummary = rootEl.querySelector("[data-bench-sr-summary]");
    this.srSummaryEl = srSummary instanceof HTMLElement ? srSummary : null;

    const findTelemetry = (key: string): HTMLElement | null => {
      const el = rootEl.querySelector(`[data-telemetry="${key}"]`);
      return el instanceof HTMLElement ? el : null;
    };

    this.telemetryEls = {
      clk: findTelemetry("clk"),
      ch1: findTelemetry("ch1"),
      trig: findTelemetry("trig"),
      dt: findTelemetry("dt"),
    };

    this.palette = readPalette(rootEl);

    const initialMode = rootEl.dataset.mode;
    if (isBenchMode(initialMode)) {
      this.mode = initialMode;
    }

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.prefersReducedMotion = motionQuery.matches;
    this.isVisible = document.visibilityState === "visible";

    this.seedInitialState();
    this.syncModeUI();
    this.bindEvents(motionQuery);
    this.measureAndResize();
    this.renderFrame(true);
    this.updateLoopState();
  }

  private seedInitialState(): void {
    this.netPackets = [
      { edgeIndex: 0, progress: 0.42, speed: 0.72, kind: "data", hopsRemaining: 3, tag: "0x4E" },
      { edgeIndex: 2, progress: 0.68, speed: 0.76, kind: "probe", hopsRemaining: 2, tag: "0xA2" },
      { edgeIndex: 6, progress: 0.3, speed: 0.7, kind: "data", hopsRemaining: 2, tag: "0x7C" },
      { edgeIndex: 8, progress: 0.55, speed: 0.52, kind: "probe", hopsRemaining: 1, tag: "0x19" },
    ];
    this.netNodeFlash = [0.4, 0, 0.75, 0.5, 0.25, 0.35];
  }

  private bindEvents(motionQuery: MediaQueryList): void {
    for (const button of this.modeButtons) {
      button.addEventListener("click", () => {
        const next = button.dataset.benchMode;
        if (isBenchMode(next)) {
          this.setMode(next);
        }
      });
    }

    window.addEventListener("bench:set-mode", (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      const detail: unknown = event.detail;
      if (typeof detail === "object" && detail !== null && "mode" in detail) {
        const candidate = (detail as { mode: unknown }).mode;
        if (isBenchMode(candidate)) {
          this.setMode(candidate);
        }
      }
    });

    const resizeTarget = this.canvas.parentElement ?? this.canvas;
    const resizeObserver = new ResizeObserver(() => {
      this.measureAndResize();
      this.renderFrame(true);
    });
    resizeObserver.observe(resizeTarget);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        this.isIntersecting = entry.isIntersecting;
        this.updateLoopState();
      },
      { threshold: 0.01 },
    );
    intersectionObserver.observe(this.rootEl);

    document.addEventListener("visibilitychange", () => {
      this.isVisible = document.visibilityState === "visible";
      this.updateLoopState();
    });

    motionQuery.addEventListener("change", (event) => {
      this.prefersReducedMotion = event.matches;
      this.syncModeUI();
      this.updateLoopState();
      if (this.prefersReducedMotion) {
        this.renderFrame(true);
      }
    });

    const themeObserver = new MutationObserver(() => {
      this.refreshTheme();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    const colorSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
    colorSchemeQuery.addEventListener("change", () => {
      this.refreshTheme();
    });

    this.canvas.addEventListener("pointermove", (event) => {
      this.handlePointerMove(event);
    });

    this.canvas.addEventListener("pointerdown", (event) => {
      this.handlePointerDown(event);
    });

    this.canvas.addEventListener("pointerleave", () => {
      this.handlePointerLeave();
    });

    this.canvas.addEventListener("pointercancel", () => {
      this.handlePointerLeave();
    });
  }

  private updatePointerCoords(event: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.probeNormX = clamp((event.clientX - rect.left) / rect.width, 0.04, 0.96);
    this.probeNormY = clamp((event.clientY - rect.top) / rect.height, 0.08, 0.92);
  }

  private handlePointerMove(event: PointerEvent): void {
    if (this.prefersReducedMotion && event.buttons === 0) {
      return;
    }
    this.updatePointerCoords(event);
    this.pointerActive = true;
    this.rootEl.dataset.probeState = "manual";

    if (this.mode === "adc" && !this.prefersReducedMotion) {
      if (this.simTime - this.lastHoverPulseTime > 0.24) {
        this.lastHoverPulseTime = this.simTime;
        this.pulses.push({
          originX: this.probeNormX,
          startTime: this.simTime,
          amplitude: event.buttons > 0 ? 0.72 : 0.36,
        });
        if (this.pulses.length > 6) {
          this.pulses.shift();
        }
      }
    } else if (this.mode === "bus" && !this.prefersReducedMotion && event.buttons > 0) {
      if (this.simTime - this.lastHoverPulseTime > 0.22) {
        this.lastHoverPulseTime = this.simTime;
        const cycleAtProbe = Math.round(this.getBusCycleAtNormX(this.probeNormX));
        if (!this.busIrqPulseCycles.includes(cycleAtProbe)) {
          this.busIrqPulseCycles.push(cycleAtProbe);
          if (this.busIrqPulseCycles.length > 6) {
            this.busIrqPulseCycles.shift();
          }
        }
      }
    } else if (this.mode === "net") {
      const nearest = this.findNearestNetNode(this.probeNormX, this.probeNormY);
      if (nearest !== this.netHoveredNodeIdx && nearest >= 0) {
        this.netHoveredNodeIdx = nearest;
        if (!this.prefersReducedMotion) {
          this.injectNetWaveFromNode(nearest, "probe");
        }
      }
    }

    if (this.prefersReducedMotion) {
      this.renderFrame(true);
    }
  }

  private handlePointerDown(event: PointerEvent): void {
    this.updatePointerCoords(event);
    this.pointerActive = true;
    this.rootEl.dataset.probeState = "manual";

    if (this.mode === "adc") {
      this.pulses.push({
        originX: this.probeNormX,
        startTime: this.simTime,
        amplitude: 0.95,
      });
      if (this.pulses.length > 6) {
        this.pulses.shift();
      }
    } else if (this.mode === "bus") {
      const cycleAtProbe = this.getBusCycleAtNormX(this.probeNormX);
      this.busIrqPulseCycles.push(Math.round(cycleAtProbe));
      if (this.busIrqPulseCycles.length > 6) {
        this.busIrqPulseCycles.shift();
      }
    } else if (this.mode === "net") {
      const nearest = this.findNearestNetNode(this.probeNormX, this.probeNormY);
      this.netHoveredNodeIdx = nearest;
      if (nearest >= 0) {
        this.injectNetWaveFromNode(nearest, "probe");
      }
    }

    this.renderFrame(true);
  }

  private handlePointerLeave(): void {
    this.pointerActive = false;
    this.autoSweepX = this.probeNormX;
    this.netHoveredNodeIdx = -1;
    this.rootEl.dataset.probeState = "auto";
    if (this.prefersReducedMotion) {
      this.renderFrame(true);
    }
  }

  private refreshTheme(): void {
    this.palette = readPalette(this.rootEl);
    this.renderFrame(true);
  }

  private setMode(next: BenchMode): void {
    if (this.mode === next) return;
    this.mode = next;
    this.pulses = [];
    this.busIrqPulseCycles = [];
    this.netHoveredNodeIdx = -1;
    this.cachedAdcReadout = null;
    if (next === "net" && this.netPackets.length === 0) {
      this.seedInitialState();
    }
    this.syncModeUI();
    this.renderFrame(true);
  }

  private syncModeUI(): void {
    const meta = MODE_META[this.mode];
    this.rootEl.dataset.mode = this.mode;
    this.rootEl.dataset.reducedMotion = String(this.prefersReducedMotion);

    for (const button of this.modeButtons) {
      const isSelected = button.dataset.benchMode === this.mode;
      button.setAttribute("aria-pressed", String(isSelected));
      button.dataset.active = String(isSelected);
    }

    if (this.modeIndicatorEl) {
      const prefix = this.prefersReducedMotion ? "STATIC" : "LIVE";
      this.modeIndicatorEl.textContent = `${prefix} · ${meta.badge}`;
    }

    this.canvas.setAttribute("aria-label", meta.ariaLabel);
    if (this.srSummaryEl) {
      this.srSummaryEl.textContent = meta.summary;
    }
  }

  private measureAndResize(): void {
    const container = this.canvas.parentElement ?? this.canvas;
    const rect = container.getBoundingClientRect();
    const nextW = Math.max(240, Math.round(rect.width));
    const nextH = Math.max(160, Math.round(rect.height));
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);

    this.cssWidth = nextW;
    this.cssHeight = nextH;
    this.dpr = nextDpr;

    const targetPixelW = Math.round(nextW * nextDpr);
    const targetPixelH = Math.round(nextH * nextDpr);

    if (this.canvas.width !== targetPixelW || this.canvas.height !== targetPixelH) {
      this.canvas.width = targetPixelW;
      this.canvas.height = targetPixelH;
    }

    this.palette = readPalette(this.rootEl);
  }

  private updateLoopState(): void {
    const shouldRun = this.isIntersecting && this.isVisible && !this.prefersReducedMotion;
    this.rootEl.dataset.running = String(shouldRun);

    if (shouldRun) {
      if (this.rafId === null) {
        this.lastFrameTs = null;
        this.rafId = window.requestAnimationFrame(this.tick);
      }
    } else if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
      this.lastFrameTs = null;
    }
  }

  private readonly tick = (timestamp: number): void => {
    this.rafId = null;
    if (!this.isIntersecting || !this.isVisible || this.prefersReducedMotion) {
      this.rootEl.dataset.running = "false";
      return;
    }

    const rawDt = this.lastFrameTs === null ? 0 : (timestamp - this.lastFrameTs) / 1000;
    const dt = clamp(rawDt, 0, 0.05);
    this.lastFrameTs = timestamp;

    this.advanceSimulation(dt);
    this.renderFrame(false);

    this.rafId = window.requestAnimationFrame(this.tick);
  };

  private advanceSimulation(dt: number): void {
    this.simTime += dt;

    if (!this.pointerActive) {
      const targetSweep = 0.5 + 0.34 * Math.sin(this.simTime * 0.42);
      this.autoSweepX += (targetSweep - this.autoSweepX) * Math.min(1, dt * 3.5);
      this.probeNormX = this.autoSweepX;
    }

    // Expire old ADC pulses
    if (this.pulses.length > 0) {
      this.pulses = this.pulses.filter((p) => this.simTime - p.startTime < 1.6);
    }

    // Advance NET packet propagation
    if (this.mode === "net") {
      this.advanceNetSimulation(dt);
    }
  }

  private advanceNetSimulation(dt: number): void {
    for (let i = 0; i < this.netNodeFlash.length; i += 1) {
      const current = this.netNodeFlash[i] ?? 0;
      this.netNodeFlash[i] = Math.max(0, current - dt * 1.9);
    }

    const nextPackets: NetPacket[] = [];
    for (const pkt of this.netPackets) {
      pkt.progress += pkt.speed * dt;
      if (pkt.progress < 1) {
        nextPackets.push(pkt);
        continue;
      }

      const edge = NET_EDGES[pkt.edgeIndex];
      if (!edge) continue;
      const destIdx = edge.to;
      this.netNodeFlash[destIdx] = 1;

      if (pkt.hopsRemaining > 0) {
        const destNode = NET_NODES[destIdx];
        if (destNode && destNode.outEdges.length > 0) {
          const rr = this.netNodeRoundRobin[destIdx] ?? 0;
          const nextEdge = destNode.outEdges[rr % destNode.outEdges.length];
          this.netNodeRoundRobin[destIdx] = rr + 1;
          if (nextEdge !== undefined) {
            nextPackets.push({
              edgeIndex: nextEdge,
              progress: 0,
              speed: pkt.speed,
              kind: pkt.kind,
              hopsRemaining: pkt.hopsRemaining - 1,
              tag: pkt.tag,
            });
          }
        }
      }
    }

    this.netPackets = nextPackets.slice(-14);

    if (this.simTime - this.netLastSpawnTime > 0.95 && this.netPackets.length < 8) {
      this.netLastSpawnTime = this.simTime;
      const ingressNode = this.netTagCounter % 2 === 0 ? 0 : 1;
      this.injectNetWaveFromNode(ingressNode, "data");
    }
  }

  private injectNetWaveFromNode(nodeIndex: number, kind: "data" | "probe"): void {
    const node = NET_NODES[nodeIndex];
    if (!node || node.outEdges.length === 0) return;

    this.netNodeFlash[nodeIndex] = 1;
    const tag = PACKET_TAGS[this.netTagCounter % PACKET_TAGS.length] ?? "0x4E";
    this.netTagCounter += 1;

    if (kind === "probe") {
      for (const edgeIndex of node.outEdges) {
        this.netPackets.push({
          edgeIndex,
          progress: 0,
          speed: 0.85,
          kind: "probe",
          hopsRemaining: 2,
          tag,
        });
      }
    } else {
      const rr = this.netNodeRoundRobin[nodeIndex] ?? 0;
      const edgeIndex = node.outEdges[rr % node.outEdges.length];
      this.netNodeRoundRobin[nodeIndex] = rr + 1;
      if (edgeIndex !== undefined) {
        this.netPackets.push({
          edgeIndex,
          progress: 0,
          speed: 0.68,
          kind: "data",
          hopsRemaining: 3,
          tag,
        });
      }
    }

    if (this.netPackets.length > 14) {
      this.netPackets = this.netPackets.slice(-14);
    }
  }

  private findNearestNetNode(normX: number, normY: number): number {
    let bestIdx = -1;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < NET_NODES.length; i += 1) {
      const node = NET_NODES[i];
      if (!node) continue;
      const dist = Math.hypot(node.nx - normX, node.ny - normY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private sampleAdcVoltage(u: number): number {
    const phase = this.simTime * 1.65;
    let v =
      1.66 +
      0.86 * Math.sin(u * Math.PI * 3.4 + phase) +
      0.34 * Math.sin(u * Math.PI * 7.8 - phase * 1.35) +
      0.14 * Math.cos(u * Math.PI * 14.2 + phase * 1.9);

    for (const pulse of this.pulses) {
      const age = this.simTime - pulse.startTime;
      const frontDist = Math.abs(u - pulse.originX) - age * 0.55;
      const envelope = Math.exp(-age * 2.1) * Math.exp(-(frontDist * frontDist) / 0.0028);
      v += pulse.amplitude * envelope * Math.cos(frontDist * 46);
    }

    return clamp(v, 0.14, 3.16);
  }

  private getBusCycleCount(): number {
    return this.cssWidth < 420 ? 10 : 14;
  }

  private getBusScrollOffset(): number {
    return this.prefersReducedMotion ? 0.25 : this.simTime * 2.15;
  }

  private getBusCycleAtNormX(normX: number): number {
    const labelW = this.cssWidth < 420 ? 40 : 48;
    const padR = 12;
    const plotW = Math.max(1, this.cssWidth - labelW - padR);
    const px = normX * this.cssWidth;
    const u = clamp((px - labelW) / plotW, 0, 1);
    return this.getBusScrollOffset() + u * this.getBusCycleCount();
  }

  private renderFrame(forceTelemetry: boolean): void {
    const { ctx, cssWidth: w, cssHeight: h, dpr, palette } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Clear matte CRT screen
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.screen;
    ctx.fillRect(0, 0, w, h);

    const shouldUpdateTelemetry =
      forceTelemetry || this.lastTelemetryTime < 0 || this.simTime - this.lastTelemetryTime >= 0.08;

    let telemetry: TelemetryValues;
    if (this.mode === "adc") {
      telemetry = this.drawAdcMode(w, h, shouldUpdateTelemetry);
    } else if (this.mode === "bus") {
      telemetry = this.drawBusMode(w, h);
    } else {
      telemetry = this.drawNetMode(w, h);
    }

    if (shouldUpdateTelemetry) {
      this.lastTelemetryTime = this.simTime;
      this.applyTelemetry(telemetry);
    }
  }

  private applyTelemetry(values: TelemetryValues): void {
    if (this.telemetryEls.clk) this.telemetryEls.clk.textContent = values.clk;
    if (this.telemetryEls.ch1) this.telemetryEls.ch1.textContent = values.ch1;
    if (this.telemetryEls.trig) this.telemetryEls.trig.textContent = values.trig;
    if (this.telemetryEls.dt) this.telemetryEls.dt.textContent = values.dt;
  }

  private drawAdcMode(w: number, h: number, shouldUpdateTelemetry: boolean): TelemetryValues {
    const { ctx, palette } = this;
    const padL = 12;
    const padR = 12;
    const padT = 22;
    const padB = 14;
    const plotW = Math.max(1, w - padL - padR);
    const plotH = Math.max(1, h - padT - padB);

    const splitY = padT + Math.round(plotH * 0.68);
    const analogTop = padT + 4;
    const analogH = Math.max(1, splitY - analogTop - 8);
    const pwmTop = splitY + 10;
    const pwmH = Math.max(1, padT + plotH - pwmTop - 2);

    // 1. Oscilloscope 10x6 graticule
    const cols = 10;
    const rows = 6;
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.grid;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    for (let c = 0; c <= cols; c += 1) {
      const x = snapHalf(padL + (plotW * c) / cols);
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
    }
    for (let r = 0; r <= rows; r += 1) {
      const y = snapHalf(padT + (plotH * r) / rows);
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
    }
    ctx.stroke();

    // Tektronix center-axis subdivision ticks
    const midX = snapHalf(padL + plotW * 0.5);
    const midY = snapHalf(analogTop + analogH * 0.5);
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    for (let i = 0; i <= cols * 5; i += 1) {
      const tx = snapHalf(padL + (plotW * i) / (cols * 5));
      ctx.moveTo(tx, midY - 2.5);
      ctx.lineTo(tx, midY + 2.5);
    }
    for (let i = 0; i <= rows * 5; i += 1) {
      const ty = snapHalf(padT + (plotH * i) / (rows * 5));
      ctx.moveTo(midX - 2.5, ty);
      ctx.lineTo(midX + 2.5, ty);
    }
    ctx.stroke();

    // Lane divider between CH1 analog and CH2 PWM
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(padL, snapHalf(splitY));
    ctx.lineTo(padL + plotW, snapHalf(splitY));
    ctx.stroke();

    // Comparator threshold dashed reference (2.20V)
    const vThreshold = 2.2;
    const voltageToY = (v: number): number => analogTop + analogH * (1 - clamp(v / 3.3, 0, 1));
    const thY = snapHalf(voltageToY(vThreshold));
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = palette.trigger;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.moveTo(padL, thY);
    ctx.lineTo(padL + plotW, thY);
    ctx.stroke();
    ctx.restore();

    // Probe normalized u inside plot
    const probeU = clamp((this.probeNormX * w - padL) / plotW, 0.03, 0.97);
    const probeX = padL + probeU * plotW;

    // 2. Quantized sample-and-hold window around probe
    const winHalf = 0.13;
    const winStartU = clamp(probeU - winHalf, 0, 1);
    const winEndU = clamp(probeU + winHalf, 0, 1);
    const winStartX = padL + winStartU * plotW;
    const winEndX = padL + winEndU * plotW;

    ctx.fillStyle = palette.phosphor;
    ctx.globalAlpha = 0.07;
    ctx.fillRect(winStartX, analogTop, winEndX - winStartX, analogH);

    ctx.strokeStyle = palette.phosphor;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(snapHalf(winStartX), analogTop);
    ctx.lineTo(snapHalf(winStartX), analogTop + analogH);
    ctx.moveTo(snapHalf(winEndX), analogTop);
    ctx.lineTo(snapHalf(winEndX), analogTop + analogH);
    ctx.stroke();

    // 3. Smooth 12-bit analog sensor waveform (CH1)
    const sampleStepPx = 2;
    ctx.strokeStyle = palette.phosphor;
    ctx.globalAlpha = 0.96;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    for (let px = 0; px <= plotW; px += sampleStepPx) {
      const u = px / plotW;
      const v = this.sampleAdcVoltage(u);
      const y = voltageToY(v);
      if (px === 0) {
        ctx.moveTo(padL + px, y);
      } else {
        ctx.lineTo(padL + px, y);
      }
    }
    ctx.stroke();

    // 4. Quantized stair-step overlay inside capture window
    const stepSizePx = Math.max(7, Math.round(plotW / 54));
    const quantLevels = 14;
    ctx.strokeStyle = palette.ink;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    let startedStep = false;
    const sampleDots: Point2D[] = [];
    for (let x = Math.floor(winStartX / stepSizePx) * stepSizePx; x <= winEndX; x += stepSizePx) {
      const clampedX0 = Math.max(winStartX, x);
      const clampedX1 = Math.min(winEndX, x + stepSizePx);
      if (clampedX1 <= clampedX0) continue;
      const uSample = clamp((clampedX0 - padL) / plotW, 0, 1);
      const vRaw = this.sampleAdcVoltage(uSample);
      const vQuant = Math.round((vRaw / 3.3) * quantLevels) * (3.3 / quantLevels);
      const yQuant = snapHalf(voltageToY(vQuant));
      if (!startedStep) {
        ctx.moveTo(clampedX0, yQuant);
        startedStep = true;
      } else {
        ctx.lineTo(clampedX0, yQuant);
      }
      ctx.lineTo(clampedX1, yQuant);
      sampleDots.push({ x: clampedX0, y: yQuant });
    }
    ctx.stroke();

    ctx.fillStyle = palette.phosphor;
    ctx.globalAlpha = 1;
    for (const dot of sampleDots) {
      ctx.fillRect(Math.round(dot.x) - 1, Math.round(dot.y) - 1, 2.5, 2.5);
    }

    // 5. CH2 Synchronized PWM / Alert Trigger Pulse Train
    const pwmCycles = w < 420 ? 16 : 24;
    const pwmCycleW = plotW / pwmCycles;
    const pwmHighY = snapHalf(pwmTop + 2);
    const pwmLowY = snapHalf(pwmTop + pwmH - 2);

    ctx.strokeStyle = palette.trigger;
    ctx.globalAlpha = 0.94;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    let prevHigh = false;
    for (let i = 0; i < pwmCycles; i += 1) {
      const x0 = padL + i * pwmCycleW;
      const uMid = (i + 0.5) / pwmCycles;
      const vMid = this.sampleAdcVoltage(uMid);
      const isOverThreshold = vMid >= vThreshold;
      const nearProbeBoost = Math.abs(uMid - probeU) < 0.08 ? 0.14 : 0;
      const duty = isOverThreshold
        ? clamp(0.45 + ((vMid - vThreshold) / 1.1) * 0.35 + nearProbeBoost, 0.25, 0.86)
        : clamp(0.14 + (vMid / vThreshold) * 0.12 + nearProbeBoost, 0.12, 0.35);
      const fallX = x0 + pwmCycleW * duty;
      const x1 = x0 + pwmCycleW;

      if (i === 0) {
        ctx.moveTo(x0, pwmLowY);
      } else if (prevHigh) {
        ctx.lineTo(x0, pwmLowY);
      }
      ctx.lineTo(x0, pwmHighY);
      ctx.lineTo(fallX, pwmHighY);
      ctx.lineTo(fallX, pwmLowY);
      ctx.lineTo(x1, pwmLowY);
      prevHigh = false;
    }
    ctx.stroke();

    // 6. Precision Crosshair Reticle
    const probeVoltage = this.sampleAdcVoltage(probeU);
    const probeY = voltageToY(probeVoltage);
    const adcCode = Math.round((probeVoltage / 3.3) * 4095);
    const triggered = probeVoltage >= vThreshold;

    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = palette.ink;
    ctx.globalAlpha = 0.48;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(snapHalf(probeX), padT);
    ctx.lineTo(snapHalf(probeX), padT + plotH);
    ctx.moveTo(winStartX, snapHalf(probeY));
    ctx.lineTo(winEndX, snapHalf(probeY));
    ctx.stroke();
    ctx.restore();

    // Target reticle square
    const reticleColor = this.pointerActive || triggered ? palette.trigger : palette.phosphor;
    ctx.strokeStyle = reticleColor;
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(Math.round(probeX) - 4, Math.round(probeY) - 4, 8, 8);

    // Inline reticle callout tag synchronized with CH1 telemetry readout
    if (shouldUpdateTelemetry || this.cachedAdcReadout === null) {
      this.cachedAdcReadout = {
        voltage: probeVoltage.toFixed(2),
        hex: formatHex12(adcCode),
      };
    }
    const ch1Text = `${this.cachedAdcReadout.voltage}V ${this.cachedAdcReadout.hex}`;
    this.drawCalloutTag(probeX, probeY - 12, ch1Text, reticleColor, padL, padL + plotW, padT + 4);

    // 7. Corner screen annotations
    ctx.font = `500 10px ${palette.fontMono}`;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillStyle = palette.phosphor;
    ctx.globalAlpha = 0.9;
    ctx.fillText("CH1 1.0V/DIV · 12-BIT SAR", padL, 6);

    ctx.textAlign = "right";
    ctx.fillStyle = palette.trigger;
    ctx.fillText("CH2 PWM · VTH 2.20V", w - padR, 6);

    const deltaUs = Math.round((probeU - 0.5) * 400);
    const deltaSign = deltaUs >= 0 ? "+" : "-";
    const deltaStr = `${deltaSign}${String(Math.abs(deltaUs)).padStart(3, "0")} µs`;

    return {
      clk: "84.0 MHz",
      ch1: ch1Text,
      trig: triggered ? "HIGH 2.20V" : "ARM  2.20V",
      dt: deltaStr,
    };
  }

  private drawBusMode(w: number, h: number): TelemetryValues {
    const { ctx, palette } = this;
    const labelW = w < 420 ? 40 : 48;
    const padR = 12;
    const padT = 22;
    const padB = 12;
    const plotW = Math.max(1, w - labelW - padR);
    const plotH = Math.max(1, h - padT - padB);

    const laneCount = 4;
    const laneH = plotH / laneCount;
    const numCycles = this.getBusCycleCount();
    const scrollOffset = this.getBusScrollOffset();
    const cycleW = plotW / numCycles;

    const firstCycle = Math.floor(scrollOffset) - 1;
    const lastCycle = Math.ceil(scrollOffset + numCycles) + 1;

    const cycleToX = (cycle: number): number => labelW + (cycle - scrollOffset) * cycleW;

    // 1. Vertical clock guide grid + horizontal lane dividers
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.grid;
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    for (let c = firstCycle; c <= lastCycle; c += 1) {
      const x = snapHalf(cycleToX(c));
      if (x >= labelW && x <= labelW + plotW) {
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + plotH);
      }
    }
    ctx.stroke();

    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    for (let lane = 0; lane <= laneCount; lane += 1) {
      const y = snapHalf(padT + lane * laneH);
      ctx.moveTo(8, y);
      ctx.lineTo(w - padR, y);
    }
    ctx.moveTo(snapHalf(labelW), padT);
    ctx.lineTo(snapHalf(labelW), padT + plotH);
    ctx.stroke();

    // Helper for deterministic SPI transaction framing (9 cycles = 1 idle + 8 data bits)
    const getFrameInfo = (cycleIndex: number) => {
      const framePeriod = 9;
      const frameIdx = Math.floor(cycleIndex / framePeriod);
      const posInFrame = ((cycleIndex % framePeriod) + framePeriod) % framePeriod;
      const csLow = posInFrame >= 1;
      const byteVal =
        SPI_FRAMES[((frameIdx % SPI_FRAMES.length) + SPI_FRAMES.length) % SPI_FRAMES.length] ??
        0x3a;
      const bitIndex = csLow ? 8 - posInFrame : 0; // MSB first: bit 7..0
      const mosiBit = csLow ? (byteVal >> bitIndex) & 1 : 0;
      const hasInjectedIrq = this.busIrqPulseCycles.some(
        (c) => cycleIndex >= c && cycleIndex <= c + 1,
      );
      const irqHigh = (posInFrame === 0 && Math.abs(frameIdx) % 2 === 1) || hasInjectedIrq;
      return { frameIdx, posInFrame, csLow, byteVal, bitIndex, mosiBit, irqHigh };
    };

    // Clip waveform drawing to plot area
    ctx.save();
    ctx.beginPath();
    ctx.rect(labelW, padT, plotW, plotH);
    ctx.clip();

    const drawDigitalLane = (
      laneIdx: number,
      color: string,
      alpha: number,
      sampleHigh: (halfCycleIdx: number) => boolean,
    ): void => {
      const topY = snapHalf(padT + laneIdx * laneH + laneH * 0.22);
      const botY = snapHalf(padT + laneIdx * laneH + laneH * 0.78);

      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 1.5;
      ctx.beginPath();

      const startHalf = firstCycle * 2;
      const endHalf = lastCycle * 2;
      let prevState = sampleHigh(startHalf);
      let firstPoint = true;

      for (let hc = startHalf; hc <= endHalf; hc += 1) {
        const x = cycleToX(hc * 0.5);
        const state = sampleHigh(hc);
        const y = state ? topY : botY;

        if (firstPoint) {
          ctx.moveTo(x, y);
          firstPoint = false;
        } else {
          if (state !== prevState) {
            ctx.lineTo(x, prevState ? topY : botY);
          }
          ctx.lineTo(x, y);
        }
        prevState = state;
      }
      ctx.stroke();
    };

    // Lane 0: CLK
    drawDigitalLane(0, palette.ink, 0.82, (hc) => ((hc % 2) + 2) % 2 === 0);

    // Lane 1: CS_N (active low)
    drawDigitalLane(1, palette.phosphor, 0.72, (hc) => {
      const cyc = Math.floor(hc / 2);
      return !getFrameInfo(cyc).csLow;
    });

    // Lane 2: MOSI
    drawDigitalLane(2, palette.phosphor, 0.96, (hc) => {
      const cyc = Math.floor(hc / 2);
      return getFrameInfo(cyc).mosiBit === 1;
    });

    // Decoded hex frame markers along MOSI lane
    const firstFrame = Math.floor(firstCycle / 9) - 1;
    const lastFrame = Math.ceil(lastCycle / 9) + 1;
    const badgeY = padT + 2 * laneH + laneH * 0.5;
    ctx.font = `500 10px ${palette.fontMono}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let f = firstFrame; f <= lastFrame; f += 1) {
      const startX = cycleToX(f * 9 + 1);
      const endX = cycleToX(f * 9 + 9);
      const centerX = (startX + endX) * 0.5;
      if (endX < labelW || startX > labelW + plotW) continue;

      const byteVal =
        SPI_FRAMES[((f % SPI_FRAMES.length) + SPI_FRAMES.length) % SPI_FRAMES.length] ?? 0x3a;
      const hexLabel = formatHexByte(byteVal);
      const pillW = 38;
      const pillH = 15;

      ctx.fillStyle = palette.screen;
      ctx.globalAlpha = 0.94;
      ctx.fillRect(centerX - pillW * 0.5, badgeY - pillH * 0.5, pillW, pillH);

      ctx.strokeStyle = palette.phosphor;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 1;
      ctx.strokeRect(snapHalf(centerX - pillW * 0.5), snapHalf(badgeY - pillH * 0.5), pillW, pillH);

      ctx.fillStyle = palette.ink;
      ctx.globalAlpha = 0.95;
      ctx.fillText(hexLabel, centerX, badgeY + 0.5);
    }

    // Lane 3: IRQ
    drawDigitalLane(3, palette.trigger, 0.95, (hc) => {
      const cyc = Math.floor(hc / 2);
      return getFrameInfo(cyc).irqHigh;
    });

    // 2. Clock-Edge Snapped Crosshair Reticle
    const rawCycle = this.getBusCycleAtNormX(this.probeNormX);
    const snappedHalfCycle = Math.round(rawCycle * 2);
    const snappedX = snapHalf(cycleToX(snappedHalfCycle * 0.5));
    const snappedCycle = Math.floor(snappedHalfCycle / 2);
    const isRisingEdge = ((snappedHalfCycle % 2) + 2) % 2 === 0;
    const sampled = getFrameInfo(snappedCycle);

    if (snappedX >= labelW && snappedX <= labelW + plotW) {
      ctx.strokeStyle = this.pointerActive || sampled.irqHigh ? palette.trigger : palette.ink;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(snappedX, padT);
      ctx.lineTo(snappedX, padT + plotH);
      ctx.stroke();

      // Snap markers on each channel lane
      const laneStates = [isRisingEdge, !sampled.csLow, sampled.mosiBit === 1, sampled.irqHigh];
      for (let i = 0; i < laneStates.length; i += 1) {
        const high = laneStates[i] ?? false;
        const y = padT + i * laneH + laneH * (high ? 0.22 : 0.78);
        ctx.fillStyle = i === 3 ? palette.trigger : palette.phosphor;
        ctx.globalAlpha = 1;
        ctx.fillRect(Math.round(snappedX) - 2, Math.round(y) - 2, 5, 5);
      }
    }

    ctx.restore();

    // 3. Left-margin channel labels
    const labels: readonly { readonly name: string; readonly color: string }[] = [
      { name: "CLK", color: palette.ink },
      { name: "CS_N", color: palette.phosphor },
      { name: "MOSI", color: palette.phosphor },
      { name: "IRQ", color: palette.trigger },
    ];
    ctx.font = `500 10px ${palette.fontMono}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (let i = 0; i < labels.length; i += 1) {
      const item = labels[i];
      if (!item) continue;
      const cy = padT + (i + 0.5) * laneH;
      ctx.fillStyle = item.color;
      ctx.globalAlpha = 0.92;
      ctx.fillRect(8, Math.round(cy) - 3, 3, 6);
      ctx.fillStyle = palette.ink;
      ctx.globalAlpha = 0.88;
      ctx.fillText(item.name, 15, cy + 0.5);
    }

    // 4. Corner screen annotations
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillStyle = palette.phosphor;
    ctx.globalAlpha = 0.9;
    ctx.fillText("SPI0 · MODE 0 · 8-BIT MSB", 8, 6);

    ctx.textAlign = "right";
    ctx.fillStyle = palette.trigger;
    ctx.fillText(isRisingEdge ? "SNAP: CLK↑" : "SNAP: CLK↓", w - padR, 6);

    const edgeNs = Math.round((snappedHalfCycle - Math.floor(scrollOffset * 2)) * 41.67);
    const dtSign = edgeNs >= 0 ? "+" : "-";

    return {
      clk: "12.0 MHz",
      ch1: sampled.csLow
        ? `${formatHexByte(sampled.byteVal)} b${sampled.bitIndex}`
        : `${formatHexByte(sampled.byteVal)} ID`,
      trig: sampled.irqHigh ? "IRQ:HI STROBE" : isRisingEdge ? "CLK↑  LOCKED" : "CLK↓  LOCKED",
      dt: `${dtSign}${String(Math.abs(edgeNs)).padStart(3, "0")} ns`,
    };
  }

  private drawNetMode(w: number, h: number): TelemetryValues {
    const { ctx, palette } = this;
    const padX = Math.max(12, Math.min(20, w * 0.03));
    const padY = Math.max(22, Math.min(28, h * 0.1));
    const plotW = Math.max(1, w - padX * 2);
    const plotH = Math.max(1, h - padY * 2);

    // 1. Subtle PCB dot/hairline grid
    const gridStep = 24;
    ctx.strokeStyle = palette.grid;
    ctx.globalAlpha = 0.32;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = padX; x <= w - padX; x += gridStep) {
      const sx = snapHalf(x);
      ctx.moveTo(sx, padY - 4);
      ctx.lineTo(sx, h - 10);
    }
    for (let y = padY; y <= h - 10; y += gridStep) {
      const sy = snapHalf(y);
      ctx.moveTo(padX, sy);
      ctx.lineTo(w - padX, sy);
    }
    ctx.stroke();

    // Precompute edge paths
    const edgePaths = NET_EDGES.map((edge) => {
      const pts = buildEdgePath(edge, w, h);
      const metrics = measurePolyline(pts);
      return { edge, pts, metrics };
    });

    // 2. Draw Manhattan / 45-deg PCB traces + junction vias
    ctx.lineCap = "square";
    ctx.lineJoin = "miter";
    for (const item of edgePaths) {
      const first = item.pts[0];
      if (!first) continue;

      ctx.strokeStyle = palette.grid;
      ctx.globalAlpha = item.edge.style === "bottom-rail" ? 0.8 : 0.95;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < item.pts.length; i += 1) {
        const pt = item.pts[i];
        if (pt) ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();

      // Subtle PCB vias at intermediate bends
      for (let i = 1; i < item.pts.length - 1; i += 1) {
        const pt = item.pts[i];
        if (!pt) continue;
        ctx.fillStyle = palette.screen;
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = palette.grid;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // 3. Draw propagating packet pulses along traces
    for (const pkt of this.netPackets) {
      const pathData = edgePaths[pkt.edgeIndex];
      if (!pathData || pathData.pts.length < 2) continue;

      const tailT = Math.max(0, pkt.progress - 0.16);
      const headT = clamp(pkt.progress, 0, 1);
      const color = pkt.kind === "probe" ? palette.trigger : palette.phosphor;

      // Sample tail-to-head crisp pulse segment
      const steps = 6;
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let s = 0; s <= steps; s += 1) {
        const t = tailT + ((headT - tailT) * s) / steps;
        const pt = samplePolyline(
          pathData.pts,
          pathData.metrics.lengths,
          pathData.metrics.total,
          t,
        );
        if (s === 0) {
          ctx.moveTo(pt.x, pt.y);
        } else {
          ctx.lineTo(pt.x, pt.y);
        }
      }
      ctx.stroke();

      // Sharp leading packet marker
      const headPt = samplePolyline(
        pathData.pts,
        pathData.metrics.lengths,
        pathData.metrics.total,
        headT,
      );
      ctx.fillStyle = palette.ink;
      ctx.globalAlpha = 1;
      ctx.fillRect(Math.round(headPt.x) - 2, Math.round(headPt.y) - 2, 4.5, 4.5);
    }

    // 4. Nearest target node for probe reticle
    const activeNodeIdx = this.pointerActive
      ? this.findNearestNetNode(this.probeNormX, this.probeNormY)
      : Math.floor(this.simTime * 0.8) % NET_NODES.length;

    // 5. Draw 6 PCB IC/hardware nodes
    const nodeW = w < 420 ? 48 : 58;
    const nodeH = w < 420 ? 28 : 32;

    for (let i = 0; i < NET_NODES.length; i += 1) {
      const node = NET_NODES[i];
      if (!node) continue;
      const cx = padX + node.nx * plotW;
      const cy = padY + node.ny * plotH;
      const x = Math.round(cx - nodeW * 0.5);
      const y = Math.round(cy - nodeH * 0.5);
      const flash = this.netNodeFlash[i] ?? 0;
      const isFocused = i === activeNodeIdx;

      // Recessed IC body
      ctx.fillStyle = palette.screen;
      ctx.globalAlpha = 1;
      ctx.fillRect(x, y, nodeW, nodeH);

      // Subtle active fill tint
      if (flash > 0.05 || isFocused) {
        ctx.fillStyle = isFocused && this.pointerActive ? palette.trigger : palette.phosphor;
        ctx.globalAlpha = Math.max(flash * 0.14, isFocused ? 0.1 : 0);
        ctx.fillRect(x, y, nodeW, nodeH);
      }

      // Crisp 1px border
      ctx.strokeStyle =
        isFocused && this.pointerActive
          ? palette.trigger
          : flash > 0.25 || isFocused
            ? palette.phosphor
            : palette.grid;
      ctx.globalAlpha = 1;
      ctx.lineWidth = isFocused ? 1.5 : 1;
      ctx.strokeRect(snapHalf(x), snapHalf(y), nodeW, nodeH);

      // Pin-1 corner fiducial dot
      ctx.fillStyle = flash > 0.2 ? palette.trigger : palette.phosphor;
      ctx.globalAlpha = flash > 0.2 || isFocused ? 1 : 0.45;
      ctx.fillRect(x + 3, y + 3, 3, 3);

      // Node label + role
      ctx.font = `500 ${w < 420 ? 10 : 11}px ${palette.fontMono}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = palette.ink;
      ctx.globalAlpha = 0.96;
      ctx.fillText(node.id, cx, cy - 4);

      ctx.font = `400 8.5px ${palette.fontMono}`;
      ctx.fillStyle = isFocused ? palette.phosphor : palette.ink;
      ctx.globalAlpha = isFocused ? 0.92 : 0.55;
      ctx.fillText(node.role, cx, cy + 7.5);

      // Precision target reticle brackets around focused node
      if (isFocused) {
        const b = 5;
        const pad = 4;
        ctx.strokeStyle = this.pointerActive ? palette.trigger : palette.phosphor;
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 1;
        ctx.beginPath();
        // TL
        ctx.moveTo(snapHalf(x - pad), snapHalf(y - pad + b));
        ctx.lineTo(snapHalf(x - pad), snapHalf(y - pad));
        ctx.lineTo(snapHalf(x - pad + b), snapHalf(y - pad));
        // TR
        ctx.moveTo(snapHalf(x + nodeW + pad - b), snapHalf(y - pad));
        ctx.lineTo(snapHalf(x + nodeW + pad), snapHalf(y - pad));
        ctx.lineTo(snapHalf(x + nodeW + pad), snapHalf(y - pad + b));
        // BL
        ctx.moveTo(snapHalf(x - pad), snapHalf(y + nodeH + pad - b));
        ctx.lineTo(snapHalf(x - pad), snapHalf(y + nodeH + pad));
        ctx.lineTo(snapHalf(x - pad + b), snapHalf(y + nodeH + pad));
        // BR
        ctx.moveTo(snapHalf(x + nodeW + pad - b), snapHalf(y + nodeH + pad));
        ctx.lineTo(snapHalf(x + nodeW + pad), snapHalf(y + nodeH + pad));
        ctx.lineTo(snapHalf(x + nodeW + pad), snapHalf(y + nodeH + pad - b));
        ctx.stroke();
      }
    }

    // 6. Corner screen annotations
    ctx.font = `500 10px ${palette.fontMono}`;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillStyle = palette.phosphor;
    ctx.globalAlpha = 0.9;
    ctx.fillText("PCB ROUTE · 6-NODE MESH", padX, 6);

    ctx.textAlign = "right";
    ctx.fillStyle = palette.trigger;
    ctx.fillText(this.pointerActive ? "TAP/HOVER: INJECT" : "AUTO TX DISPATCH", w - padX, 6);

    const activeNode = NET_NODES[activeNodeIdx] ?? NET_NODES[0];
    const leadPacket = this.netPackets[this.netPackets.length - 1];
    const hopLatencyUs = 14 + (activeNodeIdx >= 0 ? activeNodeIdx * 4 : 0);

    return {
      clk: "100 Mbps",
      ch1: `${activeNode?.id ?? "PHY0"} ${leadPacket?.tag ?? "0x4E"}`,
      trig: `PKT ${String(this.netPackets.length).padStart(2, "0")} · ${this.pointerActive ? "INJ" : "TX "}`,
      dt: `+${String(hopLatencyUs).padStart(3, "0")} µs`,
    };
  }

  private drawCalloutTag(
    anchorX: number,
    anchorY: number,
    text: string,
    accentColor: string,
    minX: number,
    maxX: number,
    minY: number,
  ): void {
    const { ctx, palette } = this;
    ctx.font = `500 10px ${palette.fontMono}`;
    const textW = ctx.measureText(text).width;
    const boxW = Math.ceil(textW + 10);
    const boxH = 16;

    const placeLeft = anchorX + 10 + boxW > maxX;
    const bx = clamp(placeLeft ? anchorX - 10 - boxW : anchorX + 10, minX, maxX - boxW);
    const by = Math.max(minY, anchorY - boxH * 0.5);

    ctx.fillStyle = palette.screen;
    ctx.globalAlpha = 0.92;
    ctx.fillRect(bx, by, boxW, boxH);

    ctx.strokeStyle = accentColor;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1;
    ctx.strokeRect(snapHalf(bx), snapHalf(by), boxW, boxH);

    ctx.fillStyle = palette.ink;
    ctx.globalAlpha = 0.96;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, bx + 5, by + boxH * 0.5 + 0.5);
  }
}

export function initLiveBench(): void {
  const roots = document.querySelectorAll("[data-live-bench]");
  for (const el of roots) {
    if (!(el instanceof HTMLElement)) continue;
    if (el.dataset.benchBound === "true") continue;

    const canvas = el.querySelector("[data-bench-canvas]");
    if (!(canvas instanceof HTMLCanvasElement)) continue;

    const ctx = canvas.getContext("2d");
    if (!ctx) continue;

    el.dataset.benchBound = "true";
    new LiveBenchController(el, canvas, ctx);
  }
}

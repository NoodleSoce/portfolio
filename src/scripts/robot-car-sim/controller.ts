import {
  type CarTelemetry,
  createSimulation,
  DEFAULT_SIM_PARAMS,
  type MassOption,
  type RobotCarSimulation,
  SIM_DT,
  type SimParams,
  type SimulationSnapshot,
} from "./physics";
import { readThemePalette, renderSimulationFrame, type ThemePalette } from "./renderer";

const MAX_SUBSTEPS_PER_FRAME = 8;
const MAX_FRAME_DT = 0.05;
const RAD_TO_DEG = 180 / Math.PI;

function formatSigned(value: number, decimals: number): string {
  const fixed = Math.abs(value).toFixed(decimals);
  if (fixed === (0).toFixed(decimals)) return `+${fixed}`;
  return value < 0 ? `-${fixed}` : `+${fixed}`;
}

function formatPhase(phase: CarTelemetry["phase"]): string {
  switch (phase) {
    case "straight-1":
      return "STRAIGHT 1";
    case "hairpin":
      return "HAIRPIN";
    case "straight-2":
      return "STRAIGHT 2";
    case "finish":
      return "FINISH";
  }
}

function formatResult(car: CarTelemetry): string {
  if (car.status === "finished" && car.finishTime !== null) {
    return `FINISH t=${car.finishTime.toFixed(2)}s`;
  }
  if (car.status === "crashed" && car.crashS !== null) {
    return `WALL @ s=${car.crashS.toFixed(2)}m`;
  }
  if (car.status === "timeout") {
    return "TIMEOUT";
  }
  return "RUNNING";
}

const HUD_FIELDS = [
  "t",
  "s",
  "v",
  "u",
  "vbatt",
  "delta",
  "psi",
  "r",
  "ey",
  "alphar",
  "minclr",
  "phase",
] as const;

type HudField = (typeof HUD_FIELDS)[number];

interface CarHudRefs {
  readonly fields: Readonly<Record<HudField, HTMLElement | null>>;
  readonly result: HTMLElement | null;
}

const READOUT_KEYS = ["mu", "bias", "backlash", "charge"] as const;
type ReadoutKey = (typeof READOUT_KEYS)[number];
type ReadoutRefs = Readonly<Record<ReadoutKey, HTMLElement | null>>;

function queryCarHudRefs(root: HTMLElement, prefix: "ol" | "cl"): CarHudRefs {
  const fields: Partial<Record<HudField, HTMLElement | null>> = {};
  for (const field of HUD_FIELDS) {
    fields[field] = root.querySelector<HTMLElement>(`[data-hud="${prefix}-${field}"]`);
  }
  return {
    fields: fields as Record<HudField, HTMLElement | null>,
    result: root.querySelector<HTMLElement>(`[data-hud="${prefix}-result"]`),
  };
}

function queryReadoutRefs(root: HTMLElement): ReadoutRefs {
  const refs: Partial<Record<ReadoutKey, HTMLElement | null>> = {};
  for (const key of READOUT_KEYS) {
    refs[key] = root.querySelector<HTMLElement>(`[data-val="${key}"]`);
  }
  return refs as ReadoutRefs;
}

function updateCarHud(hud: CarHudRefs, car: CarTelemetry): void {
  const set = (field: HudField, text: string): void => {
    const el = hud.fields[field];
    if (el && el.textContent !== text) {
      el.textContent = text;
    }
  };

  set("t", `${car.t.toFixed(2)} s`);
  set("s", `${car.s.toFixed(2)} m`);
  set("v", `${car.vHat.toFixed(2)} / ${car.vx.toFixed(2)} m/s`);
  set("u", `${(car.u * 100).toFixed(0)}% (${car.u.toFixed(2)})`);
  set("vbatt", `${car.vBatt.toFixed(2)} V`);
  set(
    "delta",
    `${formatSigned(car.deltaCmd * RAD_TO_DEG, 1)}° / ${formatSigned(car.delta * RAD_TO_DEG, 1)}°`,
  );
  set("psi", `${(car.psiHat * RAD_TO_DEG).toFixed(1)}° / ${(car.psiRef * RAD_TO_DEG).toFixed(1)}°`);
  set("r", `${formatSigned(car.r, 2)} rad/s`);
  set("ey", `${formatSigned(car.eY, 3)} m`);
  set("alphar", `${formatSigned(car.alphaR * RAD_TO_DEG, 1)}°`);
  const minClrText =
    Math.abs(car.minClearance) < 0.0005 ? "0.000 m" : `${car.minClearance.toFixed(3)} m`;
  set("minclr", minClrText);
  set("phase", formatPhase(car.phase));

  const resultEl = hud.result;
  if (resultEl) {
    const resultText = formatResult(car);
    if (resultEl.textContent !== resultText) {
      resultEl.textContent = resultText;
    }
    if (resultEl.dataset.status !== car.status) {
      resultEl.dataset.status = car.status;
    }
  }
}

function mountBench(root: HTMLElement): void {
  if (root.dataset.mounted === "true") return;
  root.dataset.mounted = "true";

  const canvas = root.querySelector<HTMLCanvasElement>("[data-sim-canvas]");
  if (!canvas) return;

  const statusBadge = root.querySelector<HTMLElement>("[data-sim-status]");
  const viewModeBadge = root.querySelector<HTMLElement>("[data-view-mode]");
  const calBadge = root.querySelector<HTMLElement>("[data-ol-cal]");
  const liveSummary = root.querySelector<HTMLElement>("[data-sim-summary]");

  const btnRun = root.querySelector<HTMLButtonElement>('[data-action="run"]');
  const btnPause = root.querySelector<HTMLButtonElement>('[data-action="pause"]');
  const btnStep = root.querySelector<HTMLButtonElement>('[data-action="step"]');
  const btnReset = root.querySelector<HTMLButtonElement>('[data-action="reset"]');
  const btnIr = root.querySelector<HTMLButtonElement>("[data-control-ir]");
  const massButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-control-mass]"));

  const inputMu = root.querySelector<HTMLInputElement>('[data-control="mu"]');
  const inputBias = root.querySelector<HTMLInputElement>('[data-control="bias"]');
  const inputBacklash = root.querySelector<HTMLInputElement>('[data-control="backlash"]');
  const inputCharge = root.querySelector<HTMLInputElement>('[data-control="charge"]');
  const inputSeed = root.querySelector<HTMLInputElement>('[data-control="seed"]');

  const olHud = queryCarHudRefs(root, "ol");
  const clHud = queryCarHudRefs(root, "cl");
  const readoutRefs = queryReadoutRefs(root);

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const colorSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");

  let reducedMotion = motionQuery.matches;
  let params: SimParams = { ...DEFAULT_SIM_PARAMS };
  let sim: RobotCarSimulation = createSimulation(params);
  let snapshot: SimulationSnapshot = sim.getSnapshot();
  let palette: ThemePalette = readThemePalette(root);
  let running = false;
  let rafId: number | null = null;
  let lastFrameMs = 0;
  let accumulator = 0;
  let isIntersecting = true;
  let lastAnnouncedSummary = "";

  const setReadout = (key: ReadoutKey, value: string): void => {
    const el = readoutRefs[key];
    if (el && el.textContent !== value) el.textContent = value;
  };

  const syncControlReadouts = (): void => {
    setReadout("mu", params.mu.toFixed(2));
    setReadout("bias", `${formatSigned(params.steerBiasDeg, 1)}°`);
    setReadout("backlash", `${params.backlashDeg.toFixed(1)}°`);
    setReadout("charge", `${Math.round(params.initialChargePct)}%`);

    for (const btn of massButtons) {
      const m = Number(btn.dataset.controlMass);
      const active = m === params.massGrams;
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.dataset.active = active ? "true" : "false";
    }

    if (btnIr) {
      btnIr.setAttribute("aria-pressed", params.irEdgeSensor ? "true" : "false");
      btnIr.dataset.active = params.irEdgeSensor ? "true" : "false";
      btnIr.textContent = params.irEdgeSensor ? "IR Edge: ON" : "IR Edge: OFF";
    }
  };

  const syncStatusBadges = (): void => {
    root.dataset.simState = "ready";
    root.dataset.reducedMotion = reducedMotion ? "true" : "false";
    root.dataset.olStatus = snapshot.openLoop.status;
    root.dataset.clStatus = snapshot.closedLoop.status;

    if (viewModeBadge) {
      viewModeBadge.textContent = reducedMotion ? "ORTHO TOP-DOWN (STATIC)" : "3D PERSPECTIVE";
    }

    if (calBadge) {
      calBadge.textContent = `OL CAL t1=${snapshot.calibration.t1.toFixed(2)}s · t2=${snapshot.calibration.t2.toFixed(2)}s`;
    }

    if (statusBadge) {
      if (reducedMotion) {
        statusBadge.textContent = snapshot.done ? "STATIC COMPLETE" : "STATIC STEP";
      } else if (running) {
        statusBadge.textContent = "RUNNING";
      } else if (snapshot.done) {
        statusBadge.textContent = "COMPLETE";
      } else {
        statusBadge.textContent = "PAUSED";
      }
    }

    if (btnRun) {
      btnRun.setAttribute("aria-pressed", running ? "true" : "false");
      btnRun.dataset.active = running ? "true" : "false";
    }
    if (btnPause) {
      btnPause.setAttribute("aria-pressed", !running && !snapshot.done ? "true" : "false");
      btnPause.dataset.active = !running && !snapshot.done ? "true" : "false";
    }
  };

  const announceIfCompleted = (): void => {
    if (!liveSummary || !snapshot.done) return;
    const summary = `Run complete. Open-loop: ${formatResult(snapshot.openLoop)}. Rev 2 closed-loop: ${formatResult(snapshot.closedLoop)}, minimum clearance ${snapshot.closedLoop.minClearance.toFixed(2)} meters.`;
    if (summary !== lastAnnouncedSummary) {
      lastAnnouncedSummary = summary;
      liveSummary.textContent = summary;
    }
  };

  const renderAll = (): void => {
    renderSimulationFrame(canvas, snapshot, palette, reducedMotion);
    updateCarHud(olHud, snapshot.openLoop);
    updateCarHud(clHud, snapshot.closedLoop);
    syncStatusBadges();
    announceIfCompleted();
  };

  const stopLoop = (): void => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    running = false;
    syncStatusBadges();
  };

  const tick = (nowMs: number): void => {
    rafId = null;
    if (!running || reducedMotion || document.hidden || !isIntersecting) {
      return;
    }

    const elapsed = lastFrameMs > 0 ? Math.min((nowMs - lastFrameMs) / 1000, MAX_FRAME_DT) : 0;
    lastFrameMs = nowMs;
    accumulator += elapsed;

    let substeps = 0;
    while (accumulator >= SIM_DT && substeps < MAX_SUBSTEPS_PER_FRAME && !snapshot.done) {
      snapshot = sim.step(1);
      accumulator -= SIM_DT;
      substeps += 1;
    }

    if (substeps === MAX_SUBSTEPS_PER_FRAME && accumulator > SIM_DT * MAX_SUBSTEPS_PER_FRAME) {
      accumulator = 0;
    }

    renderAll();

    if (snapshot.done) {
      stopLoop();
      return;
    }

    rafId = requestAnimationFrame(tick);
  };

  const startLoop = (): void => {
    if (reducedMotion) {
      // Never start a rAF loop under reduced motion; compute final static trajectories immediately.
      if (snapshot.done) {
        sim = createSimulation(params);
      }
      snapshot = sim.runToCompletion();
      renderAll();
      return;
    }

    if (snapshot.done) {
      sim = createSimulation(params);
      snapshot = sim.getSnapshot();
    }

    running = true;
    lastFrameMs = performance.now();
    accumulator = 0;
    syncStatusBadges();

    if (!document.hidden && isIntersecting && rafId === null) {
      rafId = requestAnimationFrame(tick);
    }
  };

  const resetSimulation = (autoStartOrComplete: boolean): void => {
    stopLoop();
    sim = createSimulation(params);
    accumulator = 0;
    lastAnnouncedSummary = "";

    if (reducedMotion) {
      snapshot = autoStartOrComplete ? sim.runToCompletion() : sim.getSnapshot();
      renderAll();
      return;
    }

    snapshot = sim.getSnapshot();
    renderAll();
    if (autoStartOrComplete) {
      startLoop();
    }
  };

  const updateParams = (patch: Partial<SimParams>, autoStart = reducedMotion): void => {
    params = { ...params, ...patch };
    syncControlReadouts();
    resetSimulation(autoStart);
  };

  // Wire buttons
  btnRun?.addEventListener("click", () => {
    startLoop();
  });

  btnPause?.addEventListener("click", () => {
    stopLoop();
    renderAll();
  });

  btnStep?.addEventListener("click", () => {
    stopLoop();
    if (snapshot.done) {
      sim = createSimulation(params);
    }
    snapshot = sim.advanceBy(0.1);
    renderAll();
  });

  btnReset?.addEventListener("click", () => {
    resetSimulation(false);
  });

  for (const btn of massButtons) {
    btn.addEventListener("click", () => {
      const m: MassOption = btn.dataset.controlMass === "575" ? 575 : 850;
      if (m !== params.massGrams) {
        updateParams({ massGrams: m }, true);
      }
    });
  }

  btnIr?.addEventListener("click", () => {
    updateParams({ irEdgeSensor: !params.irEdgeSensor }, true);
  });

  inputMu?.addEventListener("input", () => {
    updateParams({ mu: Number(inputMu.value) });
  });

  inputBias?.addEventListener("input", () => {
    updateParams({ steerBiasDeg: Number(inputBias.value) });
  });

  inputBacklash?.addEventListener("input", () => {
    updateParams({ backlashDeg: Number(inputBacklash.value) });
  });

  inputCharge?.addEventListener("input", () => {
    updateParams({ initialChargePct: Number(inputCharge.value) });
  });

  inputSeed?.addEventListener("change", () => {
    const parsed = Math.max(1, Math.min(9999, Math.trunc(Number(inputSeed.value) || 1)));
    inputSeed.value = String(parsed);
    updateParams({ seed: parsed });
  });

  // Pause on hidden tab, resume cleanly if still running
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    } else if (running && !reducedMotion && isIntersecting && !snapshot.done && rafId === null) {
      lastFrameMs = performance.now();
      accumulator = 0;
      rafId = requestAnimationFrame(tick);
    }
  });

  // Pause when scrolled offscreen
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        isIntersecting = entry.isIntersecting;
        if (!isIntersecting && rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        } else if (
          isIntersecting &&
          running &&
          !reducedMotion &&
          !document.hidden &&
          !snapshot.done &&
          rafId === null
        ) {
          lastFrameMs = performance.now();
          accumulator = 0;
          rafId = requestAnimationFrame(tick);
        }
      },
      { threshold: 0.05 },
    );
    observer.observe(root);
  }

  // Refresh canvas palette on light/dark theme toggle
  const refreshPalette = (): void => {
    palette = readThemePalette(root);
    renderAll();
  };

  const themeObserver = new MutationObserver(refreshPalette);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  colorSchemeQuery.addEventListener("change", refreshPalette);

  // React to reduced-motion preference changes
  motionQuery.addEventListener("change", (event) => {
    reducedMotion = event.matches;
    if (reducedMotion) {
      stopLoop();
      sim = createSimulation(params);
      snapshot = sim.runToCompletion();
      renderAll();
    } else {
      renderAll();
    }
  });

  // Redraw crisply when canvas container resizes
  if ("ResizeObserver" in window) {
    const resizeObserver = new ResizeObserver(() => {
      renderSimulationFrame(canvas, snapshot, palette, reducedMotion);
    });
    resizeObserver.observe(canvas);
  }

  // Initial mount
  syncControlReadouts();
  if (reducedMotion) {
    snapshot = sim.runToCompletion();
    renderAll();
  } else {
    renderAll();
    startLoop();
  }
}

export function mountRobotCarBenches(): void {
  const benches = document.querySelectorAll<HTMLElement>("[data-robot-car-bench]");
  for (const bench of benches) {
    mountBench(bench);
  }
}

import {
  createDebianServerSim,
  type NodeVisualStatus,
  type ScenarioId,
  type SimulationSnapshot,
  type SimulationToggles,
} from "./model";
import {
  buildOrthogonalPath,
  computeTopologyLayout,
  DEFAULT_TOPOLOGY,
  type TopologyNodeId,
} from "./topology";

const REPLAY_INTERVAL_MS = 950;
const PACKET_SPEED_PX = 215;
const PULSE_HZ = 1.5;

const STATUS_LABELS: Readonly<Record<NodeVisualStatus, string>> = {
  healthy: "HEALTHY",
  active: "ACTIVE HOP",
  shielded: "SHIELDED",
  blocked: "BLOCKED (403)",
  faulted: "FAULTED",
  recovering: "RECOVERING",
  frozen: "FROZEN (100%)",
  locked: "LOCKED (LUKS)",
  alerting: "ALERTING",
  bypassed: "BYPASSED",
  offline: "OFFLINE",
};

const SCENARIO_IDS = new Set([
  "zero-port-request",
  "crowdsec-block",
  "container-rollback",
  "log-flood",
  "power-luks",
]);
const TOGGLE_DEFS: readonly (readonly [keyof SimulationToggles, string, string, string])[] = [
  ["crowdsecEnabled", '[data-toggle="crowdsec"]', "Enabled", "Off"],
  ["journaldCapped", '[data-toggle="journald"]', "200M", "Uncapped"],
  ["pi5Enabled", '[data-toggle="pi5"]', "+ Pi 5", "Off"],
];

const setVis = (el: SVGElement | null | undefined, on: boolean) =>
  el?.setAttribute("visibility", on ? "visible" : "hidden");
const setPressed = (btn: HTMLButtonElement, on: boolean) => {
  btn.dataset.active = String(on);
  btn.setAttribute("aria-pressed", String(on));
};
const moveDots = (els: readonly (SVGCircleElement | null)[], x: number, y: number) => {
  const [sx, sy] = [x.toFixed(1), y.toFixed(1)];
  for (const c of els) {
    c?.setAttribute("cx", sx);
    c?.setAttribute("cy", sy);
  }
};

function mountBench(root: HTMLElement): void {
  if (root.dataset.mounted === "true") return;
  root.dataset.mounted = "true";

  const layout = computeTopologyLayout(DEFAULT_TOPOLOGY);
  const sim = createDebianServerSim(DEFAULT_TOPOLOGY);
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  const inView = () => {
    const r = root.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
  };

  let reducedMotion = mq.matches;
  let disposed = false;
  let visible = inView();
  let segs: { el: SVGPathElement; tone: string; len: number }[] = [];
  let totalLen = 0;
  let rafId: number | null = null;
  let replayId: number | null = null;
  let lastMs = 0;
  let dist = 0;
  let phase = 0;

  const q = <T extends Element = HTMLElement>(s: string) => root.querySelector<T>(s);
  const qAll = <T extends Element = HTMLElement>(s: string) =>
    Array.from(root.querySelectorAll<T>(s));
  const setText = (s: string, t: string) => {
    const el = q(s);
    if (el) el.textContent = t;
  };

  const hopGlows = qAll<SVGPathElement>("[data-hop-glow]");
  const hopLines = qAll<SVGPathElement>("[data-hop-line]");
  const packetGroup = q<SVGGElement>("[data-packet-group]");
  const packetDots = ["pulse", "halo", "dot", "core"].map((k) =>
    q<SVGCircleElement>(`[data-packet-${k}]`),
  );
  const staticEnd = q<SVGGElement>("[data-packet-endpoint]");
  const staticDots = ["ring", "dot"].map((k) => q<SVGCircleElement>(`[data-endpoint-${k}]`));
  const scenarioBtns = qAll<HTMLButtonElement>("[data-scenario-btn]");
  const stepSlots = qAll<HTMLLIElement>("[data-step-slot]");
  const nodeEls = new Map(
    qAll<SVGAElement>("[data-node-id]").flatMap((el) => {
      const id = el.dataset.nodeId as TopologyNodeId | undefined;
      return id && layout.nodeById.has(id) ? [[id, el] as const] : [];
    }),
  );

  const stopReplay = () => {
    if (replayId !== null) window.clearInterval(replayId);
    replayId = null;
  };
  const stopRaf = () => {
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    rafId = null;
    lastMs = 0;
  };

  const syncStatic = () => {
    const last = segs[segs.length - 1];
    if (!reducedMotion || !staticEnd || !last) return setVis(staticEnd, false);
    try {
      const pt = last.el.getPointAtLength(Math.max(0, last.len - 4));
      staticEnd.dataset.tone = last.tone;
      setVis(staticEnd, true);
      moveDots(staticDots, pt.x, pt.y);
    } catch {
      setVis(staticEnd, false);
    }
  };

  const updatePacket = () => {
    if (reducedMotion || !packetGroup || segs.length === 0 || totalLen <= 0)
      return setVis(packetGroup, false);
    let rem = dist % totalLen;
    const seg =
      segs.find((c) => {
        if (rem <= c.len) return true;
        rem -= c.len;
        return false;
      }) ?? segs[segs.length - 1];
    if (!seg) return setVis(packetGroup, false);
    try {
      const pt = seg.el.getPointAtLength(Math.max(0, Math.min(seg.len, rem)));
      const p = phase % 1;
      packetGroup.dataset.tone = seg.tone;
      setVis(packetGroup, true);
      moveDots(packetDots, pt.x, pt.y);
      packetDots[0]?.setAttribute("r", (8.5 + p * 11.5).toFixed(1));
      packetDots[0]?.setAttribute("opacity", ((1 - p) * 0.78).toFixed(2));
    } catch {
      setVis(packetGroup, false);
    }
  };

  const canAnim = () =>
    !disposed && !reducedMotion && !document.hidden && visible && segs.length > 0;
  const tick = (now: number) => {
    rafId = null;
    if (!canAnim()) return;
    if (lastMs > 0) {
      const dt = Math.min(0.05, Math.max(0, (now - lastMs) / 1000));
      dist = (dist + dt * PACKET_SPEED_PX) % Math.max(1, totalLen);
      phase = (phase + dt * PULSE_HZ) % 1;
    }
    lastMs = now;
    updatePacket();
    rafId = window.requestAnimationFrame(tick);
  };
  const ensureLoop = () => {
    if (!canAnim()) {
      stopRaf();
      setVis(packetGroup, false);
      return syncStatic();
    }
    setVis(staticEnd, false);
    if (rafId === null) {
      lastMs = 0;
      rafId = window.requestAnimationFrame(tick);
    }
  };

  const syncHops = (snap: SimulationSnapshot) => {
    segs = [];
    totalLen = 0;
    for (let i = 0; i < Math.min(hopGlows.length, hopLines.length); i += 1) {
      const [glow, line, hop] = [hopGlows[i], hopLines[i], snap.activeHops[i]];
      const [a, b] = [hop && layout.nodeById.get(hop.from), hop && layout.nodeById.get(hop.to)];
      if (!glow || !line || !hop || !a || !b) {
        setVis(glow, false);
        setVis(line, false);
        continue;
      }
      const d = buildOrthogonalPath(a, b, layout.nodes);
      for (const el of [glow, line]) {
        el.setAttribute("d", d);
        el.dataset.tone = hop.tone;
        setVis(el, true);
      }
      line.setAttribute("marker-end", `url(#ds-arrow-${hop.tone})`);
      let len = 1;
      try {
        len = Math.max(1, line.getTotalLength());
      } catch {
        // Fallback to unit length when SVG geometry is unavailable (e.g., hidden or detached DOM).
      }
      segs.push({ el: line, tone: hop.tone, len });
      totalLen += len;
    }
    dist = 0;
    phase = 0;
    if (!canAnim()) {
      stopRaf();
      setVis(packetGroup, false);
      syncStatic();
    } else {
      setVis(staticEnd, false);
      updatePacket();
      ensureLoop();
    }
  };

  const render = (snap: SimulationSnapshot, announce = false) => {
    Object.assign(root.dataset, {
      benchState: "ready",
      scenario: snap.scenarioId,
      outcomeTone: snap.outcomeTone,
      reducedMotion: String(reducedMotion),
      crowdsecEnabled: String(snap.toggles.crowdsecEnabled),
      journaldCapped: String(snap.toggles.journaldCapped),
      pi5Enabled: String(snap.toggles.pi5Enabled),
      selectedNode: snap.selectedNodeId,
      stepIndex: String(snap.stepIndex),
    });

    const stBadge = q("[data-bench-status]");
    if (stBadge) {
      stBadge.dataset.state = "ready";
      stBadge.dataset.tone = snap.outcomeTone;
      stBadge.dataset.mode = reducedMotion ? "static" : "live";
    }
    const outBadge = q("[data-outcome-badge]");
    if (outBadge) {
      outBadge.textContent = snap.outcomeBadge;
      outBadge.dataset.tone = snap.outcomeTone;
    }

    const node = layout.nodeById.get(snap.selectedNodeId);
    const nodeSt = node ? (snap.nodeStatuses[node.id] ?? "healthy") : "healthy";
    const textEntries: (readonly [string, string])[] = [
      ["[data-scenario-title]", `${snap.scenario.serial} · ${snap.scenario.title}`],
      ["[data-scenario-verdict]", snap.verdict],
      ["[data-step-counter]", `${snap.stepIndex + 1} / ${snap.stepCount}`],
      [
        "[data-step-title]",
        `${String(snap.stepIndex + 1).padStart(2, "0")} · ${snap.currentStep.title}`,
      ],
      ["[data-step-summary]", snap.currentStep.summary],
      ['[data-metric="ingress"]', snap.ingressSummary],
      ['[data-metric="host"]', snap.hostCoreSummary],
      ['[data-metric="ssd"]', snap.ssdUsedLabel],
      ['[data-metric="alert"]', snap.alertSummary],
      [
        "[data-external-status]",
        snap.toggles.pi5Enabled
          ? "MESH LINKED · EXTERNAL PROMETHEUS + LOKI + NTFY ALERTS"
          : "SINGLE-NODE BASELINE · PLANNED PI 5 MONITOR DETACHED",
      ],
      ...(node
        ? ([
            ["[data-inspect-label]", node.label],
            ["[data-inspect-layer]", node.layerLabel],
            ["[data-inspect-unit]", node.unitHint],
            ["[data-inspect-details]", node.details],
            ["[data-inspect-note]", snap.nodeNotes[node.id] ?? node.details],
            [
              "[data-inspect-resilience]",
              node.removable
                ? `${node.failureImpact} Optional entry in topology.ts.`
                : node.failureImpact,
            ],
          ] as const)
        : []),
    ];
    for (const [sel, val] of textEntries) setText(sel, val);

    const inspectBadge = q("[data-inspect-status]");
    if (inspectBadge && node) {
      inspectBadge.textContent = STATUS_LABELS[nodeSt];
      inspectBadge.dataset.status = nodeSt;
    }
    const inspectBar = q("[data-inspect-bar]");
    if (inspectBar && node) {
      inspectBar.dataset.status = nodeSt;
    }
    const notice = q("[data-telemetry-notice]");
    if (notice) {
      notice.hidden = !snap.telemetryNotice;
      notice.textContent = snap.telemetryNotice ?? "";
    }
    const ssdBar = q<SVGRectElement>("[data-ssd-bar]");
    if (ssdBar) {
      ssdBar.setAttribute("width", String(Math.max(2, Math.min(100, snap.ssdFillPct))));
      ssdBar.dataset.level =
        snap.ssdFillPct >= 90 ? "danger" : snap.ssdFillPct >= 50 ? "warn" : "ok";
    }
    const extFrame = q<SVGGElement>('[data-layer-frame="external"]');
    if (extFrame) extFrame.dataset.enabled = String(snap.toggles.pi5Enabled);

    for (const btn of scenarioBtns) setPressed(btn, btn.dataset.scenarioBtn === snap.scenarioId);
    for (const [key, sel, onL, offL] of TOGGLE_DEFS) {
      const btn = q<HTMLButtonElement>(sel);
      if (!btn) continue;
      setPressed(btn, snap.toggles[key]);
      const v = btn.querySelector<HTMLElement>("[data-toggle-val]");
      if (v) v.textContent = snap.toggles[key] ? onL : offL;
    }
    for (const [i, li] of stepSlots.entries()) {
      const step = snap.steps[i];
      li.hidden = !step;
      const reached = i <= snap.stepIndex;
      const active = i === snap.stepIndex;
      li.dataset.reached = String(reached);
      li.dataset.active = String(active);
      const btn = li.querySelector<HTMLButtonElement>("button");
      if (!step || !btn) continue;
      setPressed(btn, active);
      btn.dataset.reached = String(reached);
      btn.setAttribute("aria-label", `Step ${String(i + 1).padStart(2, "0")}: ${step.title}`);
    }
    for (const [id, el] of nodeEls.entries()) {
      const st = snap.nodeStatuses[id] ?? "healthy";
      const sel = snap.selectedNodeId === id;
      el.dataset.status = st;
      el.dataset.selected = String(sel);
      if (sel) el.setAttribute("aria-current", "true");
      else el.removeAttribute("aria-current");
      const d = el.querySelector<SVGDescElement>("[data-node-desc]");
      if (d) d.textContent = `Status: ${STATUS_LABELS[st].toLowerCase()}`;
    }

    syncHops(snap);
    if (announce)
      setText(
        "[data-bench-live]",
        `${snap.scenario.title}, step ${snap.stepIndex + 1} of ${snap.stepCount}: ${snap.outcomeBadge}.`,
      );
  };

  const act = (fn: () => SimulationSnapshot, announce = true) => {
    stopReplay();
    render(fn(), announce);
  };
  for (const btn of scenarioBtns) {
    btn.addEventListener("click", () => {
      const id = btn.dataset.scenarioBtn;
      if (id && SCENARIO_IDS.has(id)) act(() => sim.selectScenario(id as ScenarioId, false));
    });
  }
  for (const [key, sel] of TOGGLE_DEFS)
    q<HTMLButtonElement>(sel)?.addEventListener("click", () => act(() => sim.toggleOption(key)));
  for (const [i, li] of stepSlots.entries())
    li.querySelector("button")?.addEventListener("click", () => act(() => sim.setStep(i)));
  q("[data-step-prev]")?.addEventListener("click", () => act(() => sim.prevStep()));
  q("[data-step-next]")?.addEventListener("click", () => act(() => sim.nextStep()));
  q("[data-step-replay]")?.addEventListener("click", () => {
    stopReplay();
    const curr = sim.getSnapshot();
    if (reducedMotion || curr.stepCount <= 1) return render(sim.setStep(curr.stepCount - 1), true);
    let idx = 0;
    render(sim.setStep(idx), true);
    replayId = window.setInterval(() => {
      if (disposed || reducedMotion || document.hidden) return stopReplay();
      idx += 1;
      const s = sim.setStep(idx);
      render(s, false);
      if (idx >= s.stepCount - 1) stopReplay();
    }, REPLAY_INTERVAL_MS);
  });

  for (const [id, el] of nodeEls.entries()) {
    el.addEventListener("click", (e: MouseEvent) => {
      e.preventDefault();
      act(() => sim.selectNode(id), false);
    });
    el.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === " ") {
        e.preventDefault();
        act(() => sim.selectNode(id), false);
      }
    });
  }

  const obs =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          (entries) => {
            const e = entries[entries.length - 1];
            if (!e) return;
            visible = e.isIntersecting;
            if (visible) ensureLoop();
            else stopRaf();
          },
          { threshold: 0.05 },
        )
      : null;
  obs?.observe(root);

  const onVis = () => {
    if (document.hidden) {
      stopRaf();
      stopReplay();
    } else {
      ensureLoop();
    }
  };
  const onMotion = (e: MediaQueryListEvent) => {
    if (disposed) return;
    reducedMotion = e.matches;
    if (reducedMotion) {
      stopReplay();
      stopRaf();
    }
    render(sim.getSnapshot(), false);
  };
  const onHide = (e: PageTransitionEvent) => {
    stopReplay();
    stopRaf();
    if (!e.persisted && !disposed) {
      disposed = true;
      obs?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      mq.removeEventListener("change", onMotion);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
    }
  };
  const onShow = (e: PageTransitionEvent) => {
    if (!e.persisted || disposed) return;
    visible = inView();
    reducedMotion = mq.matches;
    render(sim.getSnapshot(), false);
  };

  document.addEventListener("visibilitychange", onVis);
  mq.addEventListener("change", onMotion);
  window.addEventListener("pagehide", onHide);
  window.addEventListener("pageshow", onShow);
  render(sim.getSnapshot(), false);
}

export function mountDebianServerBenches(): void {
  for (const root of document.querySelectorAll<HTMLElement>("[data-debian-server-bench]"))
    mountBench(root);
}

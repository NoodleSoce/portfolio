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

const SVG_NS = "http://www.w3.org/2000/svg";
const REPLAY_INTERVAL_MS = 900;
const PACKET_CYCLES_PER_SEC = 0.42;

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

function isScenarioId(value: string | undefined): value is ScenarioId {
  return (
    value === "zero-port-request" ||
    value === "crowdsec-block" ||
    value === "container-rollback" ||
    value === "log-flood" ||
    value === "power-luks"
  );
}

function isElementInViewport(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.bottom > 0 &&
    rect.top < window.innerHeight &&
    rect.right > 0 &&
    rect.left < window.innerWidth
  );
}

function mountBench(root: HTMLElement): void {
  if (root.dataset.mounted === "true") return;
  root.dataset.mounted = "true";

  const layout = computeTopologyLayout(DEFAULT_TOPOLOGY);
  const sim = createDebianServerSim(DEFAULT_TOPOLOGY);

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;
  let disposed = false;
  let isIntersecting = isElementInViewport(root);

  const statusBadge = root.querySelector<HTMLElement>("[data-bench-status]");
  const outcomeBadge = root.querySelector<HTMLElement>("[data-outcome-badge]");
  const verdictEl = root.querySelector<HTMLElement>("[data-scenario-verdict]");
  const scenarioTitleEl = root.querySelector<HTMLElement>("[data-scenario-title]");
  const stepCounterEl = root.querySelector<HTMLElement>("[data-step-counter]");
  const telemetryNoticeEl = root.querySelector<HTMLElement>("[data-telemetry-notice]");
  const liveStatusEl = root.querySelector<HTMLElement>("[data-bench-live]");

  const metricIngressEl = root.querySelector<HTMLElement>('[data-metric="ingress"]');
  const metricHostEl = root.querySelector<HTMLElement>('[data-metric="host"]');
  const metricSsdEl = root.querySelector<HTMLElement>('[data-metric="ssd"]');
  const metricAlertEl = root.querySelector<HTMLElement>('[data-metric="alert"]');
  const ssdBarEl = root.querySelector<SVGRectElement>("[data-ssd-bar]");

  const externalFrameEl = root.querySelector<SVGGElement>('[data-layer-frame="external"]');
  const externalStatusText = root.querySelector<SVGTextElement>("[data-external-status]");

  const activeHopsGroup = root.querySelector<SVGGElement>("[data-active-hops]");
  const packetGroup = root.querySelector<SVGGElement>("[data-packet-group]");
  const packetDot = root.querySelector<SVGCircleElement>("[data-packet-dot]");
  const packetHalo = root.querySelector<SVGCircleElement>("[data-packet-halo]");

  const traceListEl = root.querySelector<HTMLElement>("[data-trace-list]");

  const inspectLabelEl = root.querySelector<HTMLElement>("[data-inspect-label]");
  const inspectLayerEl = root.querySelector<HTMLElement>("[data-inspect-layer]");
  const inspectStatusEl = root.querySelector<HTMLElement>("[data-inspect-status]");
  const inspectUnitEl = root.querySelector<HTMLElement>("[data-inspect-unit]");
  const inspectDetailsEl = root.querySelector<HTMLElement>("[data-inspect-details]");
  const inspectNoteEl = root.querySelector<HTMLElement>("[data-inspect-note]");
  const inspectResilienceEl = root.querySelector<HTMLElement>("[data-inspect-resilience]");

  const scenarioBtns = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-scenario-btn]"));
  const toggleCrowdsecBtn = root.querySelector<HTMLButtonElement>('[data-toggle="crowdsec"]');
  const toggleJournaldBtn = root.querySelector<HTMLButtonElement>('[data-toggle="journald"]');
  const togglePi5Btn = root.querySelector<HTMLButtonElement>('[data-toggle="pi5"]');
  const prevStepBtn = root.querySelector<HTMLButtonElement>("[data-step-prev]");
  const nextStepBtn = root.querySelector<HTMLButtonElement>("[data-step-next]");
  const replayBtn = root.querySelector<HTMLButtonElement>("[data-step-replay]");

  const nodeElements = new Map<TopologyNodeId, SVGAElement>();
  for (const el of root.querySelectorAll<SVGAElement>("[data-node-id]")) {
    const id = el.dataset.nodeId as TopologyNodeId | undefined;
    if (id && layout.nodeById.has(id)) {
      nodeElements.set(id, el);
    }
  }

  let activePathEls: SVGPathElement[] = [];
  let activePathTones: string[] = [];
  let rafId: number | null = null;
  let replayTimerId: number | null = null;
  let lastFrameMs = 0;
  let packetProgress = 0;

  const stopReplay = (): void => {
    if (replayTimerId !== null) {
      window.clearInterval(replayTimerId);
      replayTimerId = null;
    }
  };

  const stopPacketRaf = (): void => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameMs = 0;
  };

  const hidePacket = (): void => {
    if (packetGroup) {
      packetGroup.setAttribute("visibility", "hidden");
    }
  };

  const updatePacketPosition = (): void => {
    if (reducedMotion || !packetGroup || !packetDot || !packetHalo || activePathEls.length === 0) {
      hidePacket();
      return;
    }

    const lengths = activePathEls.map((pathEl) => {
      try {
        return Math.max(1, pathEl.getTotalLength());
      } catch {
        return 1;
      }
    });
    const totalLength = lengths.reduce((sum, len) => sum + len, 0);
    if (totalLength <= 0) {
      hidePacket();
      return;
    }

    let targetDist = (packetProgress % 1) * totalLength;
    let chosenIdx = 0;
    for (let i = 0; i < lengths.length; i += 1) {
      const segLen = lengths[i] ?? 1;
      if (targetDist <= segLen || i === lengths.length - 1) {
        chosenIdx = i;
        break;
      }
      targetDist -= segLen;
    }

    const activePath = activePathEls[chosenIdx];
    if (!activePath) {
      hidePacket();
      return;
    }

    try {
      const clampedDist = Math.max(0, Math.min(lengths[chosenIdx] ?? 1, targetDist));
      const pt = activePath.getPointAtLength(clampedDist);
      const tone = activePathTones[chosenIdx] ?? "active";
      packetGroup.setAttribute("visibility", "visible");
      packetGroup.dataset.tone = tone;
      packetDot.setAttribute("cx", pt.x.toFixed(1));
      packetDot.setAttribute("cy", pt.y.toFixed(1));
      packetHalo.setAttribute("cx", pt.x.toFixed(1));
      packetHalo.setAttribute("cy", pt.y.toFixed(1));
    } catch {
      hidePacket();
    }
  };

  const tickPacket = (nowMs: number): void => {
    rafId = null;
    if (
      disposed ||
      reducedMotion ||
      document.hidden ||
      !isIntersecting ||
      activePathEls.length === 0
    ) {
      return;
    }

    if (lastFrameMs > 0) {
      const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
      packetProgress = (packetProgress + dt * PACKET_CYCLES_PER_SEC) % 1;
    }
    lastFrameMs = nowMs;
    updatePacketPosition();
    rafId = window.requestAnimationFrame(tickPacket);
  };

  const ensurePacketLoop = (): void => {
    if (
      disposed ||
      reducedMotion ||
      document.hidden ||
      !isIntersecting ||
      activePathEls.length === 0
    ) {
      stopPacketRaf();
      hidePacket();
      return;
    }
    if (rafId === null) {
      lastFrameMs = 0;
      rafId = window.requestAnimationFrame(tickPacket);
    }
  };

  const renderActiveHops = (snap: SimulationSnapshot): void => {
    if (!activeHopsGroup) return;
    while (activeHopsGroup.firstChild) {
      activeHopsGroup.removeChild(activeHopsGroup.firstChild);
    }

    activePathEls = [];
    activePathTones = [];

    for (const hop of snap.activeHops) {
      const fromNode = layout.nodeById.get(hop.from);
      const toNode = layout.nodeById.get(hop.to);
      if (!fromNode || !toNode) continue;

      const pathEl = document.createElementNS(SVG_NS, "path");
      pathEl.setAttribute("d", buildOrthogonalPath(fromNode, toNode));
      pathEl.setAttribute("class", "ds-hop-path");
      pathEl.dataset.tone = hop.tone;
      pathEl.setAttribute("marker-end", `url(#ds-arrow-${hop.tone})`);
      activeHopsGroup.appendChild(pathEl);

      activePathEls.push(pathEl);
      activePathTones.push(hop.tone);
    }

    packetProgress = 0;
    if (reducedMotion || activePathEls.length === 0) {
      stopPacketRaf();
      hidePacket();
    } else {
      updatePacketPosition();
      ensurePacketLoop();
    }
  };

  const renderTraceSteps = (snap: SimulationSnapshot): void => {
    if (!traceListEl) return;
    while (traceListEl.firstChild) {
      traceListEl.removeChild(traceListEl.firstChild);
    }

    for (const step of snap.steps) {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "ds-step-btn flex min-h-11 w-full items-start gap-2.5 rounded-control border px-3 py-2 text-left transition-colors";
      btn.dataset.stepIndex = String(step.index);
      const isCurrent = step.index === snap.stepIndex;
      const isReached = step.index <= snap.stepIndex;
      btn.dataset.active = String(isCurrent);
      btn.dataset.reached = String(isReached);
      btn.setAttribute("aria-pressed", String(isCurrent));

      const numSpan = document.createElement("span");
      numSpan.className =
        "ds-step-num shrink-0 pt-0.5 font-mono text-xs font-semibold tabular-nums";
      numSpan.textContent = String(step.index + 1).padStart(2, "0");

      const bodySpan = document.createElement("span");
      bodySpan.className = "min-w-0 flex-1 space-y-0.5";

      const titleSpan = document.createElement("span");
      titleSpan.className = "block text-xs font-semibold leading-snug text-ink-primary";
      titleSpan.textContent = step.title;

      const descSpan = document.createElement("span");
      descSpan.className = "block text-xs leading-relaxed text-ink-secondary";
      descSpan.textContent = step.summary;

      bodySpan.appendChild(titleSpan);
      bodySpan.appendChild(descSpan);
      btn.appendChild(numSpan);
      btn.appendChild(bodySpan);

      btn.addEventListener("click", () => {
        stopReplay();
        render(sim.setStep(step.index), true);
      });

      li.appendChild(btn);
      traceListEl.appendChild(li);
    }
  };

  const renderNodeInspector = (snap: SimulationSnapshot): void => {
    const node = layout.nodeById.get(snap.selectedNodeId);
    if (!node) return;
    const status = snap.nodeStatuses[node.id] ?? "healthy";
    const statusText = STATUS_LABELS[status];
    const note = snap.nodeNotes[node.id] ?? node.details;

    if (inspectLabelEl) inspectLabelEl.textContent = node.label;
    if (inspectLayerEl) inspectLayerEl.textContent = node.layerLabel;
    if (inspectStatusEl) {
      inspectStatusEl.textContent = statusText;
      inspectStatusEl.dataset.status = status;
    }
    if (inspectUnitEl) inspectUnitEl.textContent = node.unitHint;
    if (inspectDetailsEl) inspectDetailsEl.textContent = node.details;
    if (inspectNoteEl) inspectNoteEl.textContent = note;
    if (inspectResilienceEl) {
      inspectResilienceEl.textContent = node.removable
        ? `${node.failureImpact} Optional config entry: removable in topology.ts.`
        : node.failureImpact;
    }
  };

  const renderToggles = (toggles: SimulationToggles): void => {
    if (toggleCrowdsecBtn) {
      toggleCrowdsecBtn.setAttribute("aria-pressed", String(toggles.crowdsecEnabled));
      toggleCrowdsecBtn.dataset.active = String(toggles.crowdsecEnabled);
      const valEl = toggleCrowdsecBtn.querySelector<HTMLElement>("[data-toggle-val]");
      if (valEl) {
        valEl.textContent = toggles.crowdsecEnabled ? "Enabled" : "Disabled";
      }
    }

    if (toggleJournaldBtn) {
      toggleJournaldBtn.setAttribute("aria-pressed", String(toggles.journaldCapped));
      toggleJournaldBtn.dataset.active = String(toggles.journaldCapped);
      const valEl = toggleJournaldBtn.querySelector<HTMLElement>("[data-toggle-val]");
      if (valEl) {
        valEl.textContent = toggles.journaldCapped ? "200M Cap" : "Uncapped";
      }
    }

    if (togglePi5Btn) {
      togglePi5Btn.setAttribute("aria-pressed", String(toggles.pi5Enabled));
      togglePi5Btn.dataset.active = String(toggles.pi5Enabled);
      const valEl = togglePi5Btn.querySelector<HTMLElement>("[data-toggle-val]");
      if (valEl) {
        valEl.textContent = toggles.pi5Enabled ? "+ Planned Pi 5" : "Single-Node";
      }
    }
  };

  const render = (snap: SimulationSnapshot, announce = false): void => {
    root.dataset.benchState = "ready";
    root.dataset.scenario = snap.scenarioId;
    root.dataset.outcomeTone = snap.outcomeTone;
    root.dataset.reducedMotion = String(reducedMotion);
    root.dataset.crowdsecEnabled = String(snap.toggles.crowdsecEnabled);
    root.dataset.journaldCapped = String(snap.toggles.journaldCapped);
    root.dataset.pi5Enabled = String(snap.toggles.pi5Enabled);
    root.dataset.selectedNode = snap.selectedNodeId;
    root.dataset.stepIndex = String(snap.stepIndex);

    if (statusBadge) {
      statusBadge.dataset.state = "ready";
      statusBadge.textContent = reducedMotion ? "STATIC READY" : "SIM READY";
    }

    if (outcomeBadge) {
      outcomeBadge.textContent = snap.outcomeBadge;
      outcomeBadge.dataset.tone = snap.outcomeTone;
    }

    if (scenarioTitleEl) {
      scenarioTitleEl.textContent = `${snap.scenario.serial} · ${snap.scenario.title}`;
    }

    if (verdictEl) {
      verdictEl.textContent = snap.verdict;
    }

    if (stepCounterEl) {
      stepCounterEl.textContent = `STEP ${snap.stepIndex + 1} / ${snap.stepCount}`;
    }

    if (telemetryNoticeEl) {
      if (snap.telemetryNotice) {
        telemetryNoticeEl.hidden = false;
        telemetryNoticeEl.textContent = snap.telemetryNotice;
      } else {
        telemetryNoticeEl.hidden = true;
        telemetryNoticeEl.textContent = "";
      }
    }

    if (metricIngressEl) metricIngressEl.textContent = snap.ingressSummary;
    if (metricHostEl) metricHostEl.textContent = snap.hostCoreSummary;
    if (metricSsdEl) metricSsdEl.textContent = snap.ssdUsedLabel;
    if (metricAlertEl) metricAlertEl.textContent = snap.alertSummary;

    if (ssdBarEl) {
      const clampedWidth = Math.max(2, Math.min(100, snap.ssdFillPct));
      ssdBarEl.setAttribute("width", String(clampedWidth));
      ssdBarEl.dataset.level =
        snap.ssdFillPct >= 90 ? "danger" : snap.ssdFillPct >= 50 ? "warn" : "ok";
    }

    if (externalFrameEl) {
      externalFrameEl.dataset.enabled = String(snap.toggles.pi5Enabled);
    }
    if (externalStatusText) {
      externalStatusText.textContent = snap.toggles.pi5Enabled
        ? "MESH LINKED · EXTERNAL PROMETHEUS + LOKI + NTFY ALERTS"
        : "SINGLE-NODE BASELINE · PLANNED PI 5 MONITOR DETACHED";
    }

    for (const btn of scenarioBtns) {
      const active = btn.dataset.scenarioBtn === snap.scenarioId;
      btn.dataset.active = String(active);
      btn.setAttribute("aria-pressed", String(active));
    }

    renderToggles(snap.toggles);

    for (const [id, nodeEl] of nodeElements.entries()) {
      const status = snap.nodeStatuses[id] ?? "healthy";
      const selected = snap.selectedNodeId === id;
      nodeEl.dataset.status = status;
      nodeEl.dataset.selected = String(selected);
      if (selected) {
        nodeEl.setAttribute("aria-current", "true");
      } else {
        nodeEl.removeAttribute("aria-current");
      }
      const descEl = nodeEl.querySelector<SVGDescElement>("[data-node-desc]");
      if (descEl) {
        descEl.textContent = `Status: ${STATUS_LABELS[status].toLowerCase()}`;
      }
    }

    renderActiveHops(snap);
    renderTraceSteps(snap);
    renderNodeInspector(snap);

    if (announce && liveStatusEl) {
      liveStatusEl.textContent = `${snap.scenario.title}, step ${snap.stepIndex + 1} of ${snap.stepCount}: ${snap.outcomeBadge}.`;
    }
  };

  // Wire scenario buttons
  for (const btn of scenarioBtns) {
    btn.addEventListener("click", () => {
      const id = btn.dataset.scenarioBtn;
      if (!isScenarioId(id)) return;
      stopReplay();
      render(sim.selectScenario(id, false), true);
    });
  }

  // Wire toggles
  toggleCrowdsecBtn?.addEventListener("click", () => {
    stopReplay();
    render(sim.toggleOption("crowdsecEnabled"), true);
  });

  toggleJournaldBtn?.addEventListener("click", () => {
    stopReplay();
    render(sim.toggleOption("journaldCapped"), true);
  });

  togglePi5Btn?.addEventListener("click", () => {
    stopReplay();
    render(sim.toggleOption("pi5Enabled"), true);
  });

  // Wire step transport controls
  prevStepBtn?.addEventListener("click", () => {
    stopReplay();
    render(sim.prevStep(), true);
  });

  nextStepBtn?.addEventListener("click", () => {
    stopReplay();
    render(sim.nextStep(), true);
  });

  replayBtn?.addEventListener("click", () => {
    stopReplay();
    const curr = sim.getSnapshot();
    if (reducedMotion || curr.stepCount <= 1) {
      render(sim.setStep(curr.stepCount - 1), true);
      return;
    }

    let nextIdx = 0;
    render(sim.setStep(nextIdx), true);
    replayTimerId = window.setInterval(() => {
      if (disposed || reducedMotion || document.hidden) {
        stopReplay();
        return;
      }
      nextIdx += 1;
      const snap = sim.setStep(nextIdx);
      render(snap, false);
      if (nextIdx >= snap.stepCount - 1) {
        stopReplay();
      }
    }, REPLAY_INTERVAL_MS);
  });

  // Wire interactive SVG nodes (click + Enter / Space keyboard inspection)
  for (const [id, nodeEl] of nodeElements.entries()) {
    const activateNode = (): void => {
      stopReplay();
      render(sim.selectNode(id), false);
    };

    nodeEl.addEventListener("click", (event: MouseEvent) => {
      event.preventDefault();
      activateNode();
    });
    nodeEl.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.key === " ") {
        event.preventDefault();
        activateNode();
      }
    });
  }

  // Pause animation offscreen and on hidden tabs
  let intersectionObserver: IntersectionObserver | null = null;
  if ("IntersectionObserver" in window) {
    intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        isIntersecting = entry.isIntersecting;
        if (isIntersecting) {
          ensurePacketLoop();
        } else {
          stopPacketRaf();
        }
      },
      { threshold: 0.05 },
    );
    intersectionObserver.observe(root);
  }

  const handleVisibilityChange = (): void => {
    if (document.hidden) {
      stopPacketRaf();
      stopReplay();
    } else {
      ensurePacketLoop();
    }
  };
  document.addEventListener("visibilitychange", handleVisibilityChange);

  const handleMotionChange = (event: MediaQueryListEvent): void => {
    if (disposed) return;
    reducedMotion = event.matches;
    if (reducedMotion) {
      stopReplay();
      stopPacketRaf();
    }
    render(sim.getSnapshot(), false);
  };
  motionQuery.addEventListener("change", handleMotionChange);

  const teardown = (): void => {
    if (disposed) return;
    disposed = true;
    stopReplay();
    stopPacketRaf();
    intersectionObserver?.disconnect();
    intersectionObserver = null;
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    motionQuery.removeEventListener("change", handleMotionChange);
    window.removeEventListener("pagehide", handlePageHide);
    window.removeEventListener("pageshow", handlePageShow);
  };

  const handlePageHide = (event: PageTransitionEvent): void => {
    stopReplay();
    stopPacketRaf();
    if (!event.persisted) {
      teardown();
    }
  };

  const handlePageShow = (event: PageTransitionEvent): void => {
    if (!event.persisted || disposed) return;
    isIntersecting = isElementInViewport(root);
    reducedMotion = motionQuery.matches;
    render(sim.getSnapshot(), false);
  };

  window.addEventListener("pagehide", handlePageHide);
  window.addEventListener("pageshow", handlePageShow);

  // Initial mount
  render(sim.getSnapshot(), false);
}

export function mountDebianServerBenches(): void {
  const roots = document.querySelectorAll<HTMLElement>("[data-debian-server-bench]");
  for (const root of roots) {
    mountBench(root);
  }
}

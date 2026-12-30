import assert from "node:assert/strict";
import test from "node:test";

import {
  createDebianServerSim,
  DEFAULT_TOGGLES,
  evaluateScenario,
  SCENARIOS,
} from "../../src/scripts/debian-server-sim/model.ts";
import {
  buildOrthogonalPath,
  computeTopologyLayout,
  DEFAULT_TOPOLOGY,
  SERVICES,
  TOPOLOGY_LAYERS,
  type TopologyConfig,
  type TopologyLayer,
} from "../../src/scripts/debian-server-sim/topology.ts";

test("all 5 scenarios evaluate deterministically with valid hops and node statuses", () => {
  assert.equal(SCENARIOS.length, 5);
  assert.deepEqual(
    SCENARIOS.map((s) => s.id),
    ["zero-port-request", "crowdsec-block", "container-rollback", "log-flood", "power-luks"],
  );

  for (const scenario of SCENARIOS) {
    const snapA = evaluateScenario(scenario.id, DEFAULT_TOGGLES, DEFAULT_TOPOLOGY);
    const snapB = evaluateScenario(scenario.id, DEFAULT_TOGGLES, DEFAULT_TOPOLOGY);
    assert.deepEqual(snapA, snapB, `Scenario ${scenario.id} must be deterministic`);
    assert.ok(snapA.stepCount >= 3, `Scenario ${scenario.id} should have at least 3 steps`);
    assert.equal(snapA.stepIndex, snapA.stepCount - 1);
    assert.ok(snapA.activeHops.length > 0, `Scenario ${scenario.id} should emit active hops`);
    assert.ok(snapA.verdict.length > 20);
    assert.ok(!snapA.verdict.includes("—"), `Scenario ${scenario.id} verdict must have no em dash`);
    assert.ok(
      !/\byou\b|\byour\b/i.test(snapA.verdict),
      `Scenario ${scenario.id} verdict must avoid second-person pronouns`,
    );
  }
});

test("zero-port-request traverses NAT (0 open ports), NetBird, AdGuard, Caddy, CrowdSec, Authelia, and Forgejo", () => {
  const snap = evaluateScenario(
    "zero-port-request",
    { ...DEFAULT_TOGGLES, crowdsecEnabled: true },
    DEFAULT_TOPOLOGY,
  );

  assert.equal(snap.outcomeTone, "ok");
  assert.match(snap.outcomeBadge, /0 OPEN PORTS/i);

  const visitedNodes = new Set<string>();
  for (const hop of snap.activeHops) {
    visitedNodes.add(hop.from);
    visitedNodes.add(hop.to);
  }
  for (const required of [
    "remote-client",
    "router-nat",
    "netbird",
    "adguard",
    "caddy",
    "crowdsec",
    "authelia",
    "forgejo",
  ]) {
    assert.ok(visitedNodes.has(required), `Expected hop path to include ${required}`);
  }
  assert.equal(snap.nodeStatuses.crowdsec, "active");
  assert.equal(snap.nodeStatuses.forgejo, "active");
});

test("crowdsec-block contrasts 403 drop before Authelia/Forgejo against unfiltered pass-through when disabled", () => {
  const enabled = evaluateScenario(
    "crowdsec-block",
    { ...DEFAULT_TOGGLES, crowdsecEnabled: true },
    DEFAULT_TOPOLOGY,
  );
  assert.equal(enabled.outcomeTone, "ok");
  assert.match(enabled.outcomeBadge, /403/i);
  assert.equal(enabled.nodeStatuses.crowdsec, "blocked");
  assert.equal(enabled.nodeStatuses.caddy, "blocked");
  assert.equal(enabled.nodeStatuses.authelia, "shielded");
  assert.equal(enabled.nodeStatuses.forgejo, "shielded");
  assert.equal(
    enabled.activeHops.some((hop) => hop.to === "authelia" || hop.to === "forgejo"),
    false,
    "CrowdSec enabled should block probes before Authelia or Forgejo",
  );

  const disabled = evaluateScenario(
    "crowdsec-block",
    { ...DEFAULT_TOGGLES, crowdsecEnabled: false },
    DEFAULT_TOPOLOGY,
  );
  assert.equal(disabled.outcomeTone, "warn");
  assert.equal(disabled.nodeStatuses.crowdsec, "bypassed");
  assert.equal(disabled.nodeStatuses.authelia, "faulted");
  assert.equal(disabled.nodeStatuses.forgejo, "faulted");
  assert.equal(
    disabled.activeHops.some((hop) => hop.to === "authelia"),
    true,
    "CrowdSec disabled should allow probe traffic to reach Authelia",
  );
});

test("container-rollback faults rootless Forgejo while native systemd host-core remains healthy and rolls back", () => {
  const faultStep = evaluateScenario("container-rollback", DEFAULT_TOGGLES, DEFAULT_TOPOLOGY, 0);
  assert.equal(faultStep.nodeStatuses.forgejo, "faulted");
  assert.equal(faultStep.nodeStatuses.netbird, "healthy");
  assert.equal(faultStep.nodeStatuses.adguard, "healthy");
  assert.equal(faultStep.nodeStatuses.crowdsec, "healthy");
  assert.equal(faultStep.nodeStatuses.caddy, "active");

  const rollbackStep = evaluateScenario("container-rollback", DEFAULT_TOGGLES, DEFAULT_TOPOLOGY, 2);
  assert.equal(rollbackStep.nodeStatuses.forgejo, "recovering");

  const restoredStep = evaluateScenario("container-rollback", DEFAULT_TOGGLES, DEFAULT_TOPOLOGY, 3);
  assert.equal(restoredStep.nodeStatuses.forgejo, "healthy");
  assert.equal(restoredStep.outcomeTone, "ok");
});

test("log-flood compares journald 200M clamp against uncapped 100% SSD host freeze and keeps telemetry honest", () => {
  const capped = evaluateScenario(
    "log-flood",
    { ...DEFAULT_TOGGLES, journaldCapped: true },
    DEFAULT_TOPOLOGY,
  );
  assert.equal(capped.outcomeTone, "ok");
  assert.match(capped.ssdUsedLabel, /200 MB/i);
  assert.ok(capped.ssdFillPct < 25);
  assert.equal(capped.nodeStatuses.netbird, "active");
  assert.equal(capped.nodeStatuses.caddy, "healthy");
  assert.ok(capped.telemetryNotice && /TBD/i.test(capped.telemetryNotice));

  const uncapped = evaluateScenario(
    "log-flood",
    { ...DEFAULT_TOGGLES, journaldCapped: false },
    DEFAULT_TOPOLOGY,
  );
  assert.equal(uncapped.outcomeTone, "danger");
  assert.equal(uncapped.ssdFillPct, 100);
  assert.match(uncapped.ssdUsedLabel, /100%/i);
  assert.equal(uncapped.nodeStatuses.journald, "frozen");
  assert.equal(uncapped.nodeStatuses.caddy, "frozen");
  assert.equal(uncapped.nodeStatuses.forgejo, "frozen");
  assert.ok(uncapped.telemetryNotice && /TBD/i.test(uncapped.telemetryNotice));
});

test("power-luks contrasts Single-Node alert silence against external Pi 5 ntfy alert after LUKS reboot stall", () => {
  // Step 0 rides out short outage on 80%-capped battery
  const batteryStep = evaluateScenario(
    "power-luks",
    { ...DEFAULT_TOGGLES, pi5Enabled: false },
    DEFAULT_TOPOLOGY,
    0,
  );
  assert.equal(batteryStep.nodeStatuses.caddy, "healthy");
  assert.equal(batteryStep.nodeStatuses.forgejo, "healthy");

  // Terminal step without Pi 5: LUKS locked + silent blind spot
  const singleNode = evaluateScenario(
    "power-luks",
    { ...DEFAULT_TOGGLES, pi5Enabled: false },
    DEFAULT_TOPOLOGY,
  );
  assert.equal(singleNode.outcomeTone, "danger");
  assert.equal(singleNode.nodeStatuses.netbird, "locked");
  assert.equal(singleNode.nodeStatuses.forgejo, "locked");
  assert.equal(singleNode.nodeStatuses["pi5-monitor"], "offline");
  assert.match(singleNode.alertSummary, /silent/i);
  assert.equal(
    singleNode.activeHops.some((hop) => hop.from === "pi5-monitor"),
    false,
  );

  // Terminal step with planned Pi 5 enabled: host still LUKS locked, external Pi 5 fires ntfy alert
  const withPi5 = evaluateScenario(
    "power-luks",
    { ...DEFAULT_TOGGLES, pi5Enabled: true },
    DEFAULT_TOPOLOGY,
  );
  assert.equal(withPi5.outcomeTone, "warn");
  assert.equal(withPi5.nodeStatuses.netbird, "locked");
  assert.equal(withPi5.nodeStatuses["pi5-monitor"], "alerting");
  assert.match(withPi5.alertSummary, /ntfy/i);
  assert.equal(
    withPi5.activeHops.some((hop) => hop.from === "pi5-monitor" && hop.to === "ntfy"),
    true,
  );
});

test("omitting optional service uptime-kuma and swapping host-core to Proxmox VE degrades gracefully with zero broken nodes or edges", () => {
  assert.deepEqual(
    TOPOLOGY_LAYERS.map((layer: TopologyLayer) => layer.id),
    ["host-core", "workloads", "external"],
  );
  const customConfig: TopologyConfig = {
    ...DEFAULT_TOPOLOGY,
    hostTitle: "HP ELITEBOOK · PROXMOX VE",
    layers: TOPOLOGY_LAYERS.map((layer: TopologyLayer) =>
      layer.id === "host-core"
        ? {
            ...layer,
            label: "Proxmox VE · Host & Core LXCs",
            platform: "proxmox-ve" as const,
          }
        : layer,
    ),
    services: SERVICES.filter((svc) => svc.id !== "uptime-kuma"),
  };

  const layout = computeTopologyLayout(customConfig);
  assert.equal(layout.nodeById.has("uptime-kuma"), false);
  assert.equal(
    layout.nodes.some((n) => n.id === "uptime-kuma"),
    false,
  );
  assert.equal(
    layout.edges.some((e) => e.from === "uptime-kuma" || e.to === "uptime-kuma"),
    false,
  );

  const hostLayerFrame = layout.layers.find((layer) => layer.id === "host-core");
  assert.equal(hostLayerFrame?.platform, "proxmox-ve");
  assert.equal(hostLayerFrame?.label, "Proxmox VE · Host & Core LXCs");

  for (const scenario of SCENARIOS) {
    const snap = evaluateScenario(scenario.id, DEFAULT_TOGGLES, customConfig);
    assert.equal("uptime-kuma" in snap.nodeStatuses, false);
    assert.equal(snap.availableServiceIds.includes("uptime-kuma"), false);
    for (const hop of snap.activeHops) {
      assert.ok(layout.nodeById.has(hop.from), `Missing hop source ${hop.from}`);
      assert.ok(layout.nodeById.has(hop.to), `Missing hop target ${hop.to}`);
    }
  }

  const powerSnap = evaluateScenario("power-luks", DEFAULT_TOGGLES, customConfig);
  assert.equal(powerSnap.verdict.includes("Uptime Kuma"), false);
});

test("createDebianServerSim manages scenario selection, toggles, stepping, and node inspection cleanly", () => {
  const sim = createDebianServerSim(DEFAULT_TOPOLOGY);
  const initial = sim.getSnapshot();
  assert.equal(initial.scenarioId, "zero-port-request");

  const afterSelect = sim.selectScenario("crowdsec-block", true);
  assert.equal(afterSelect.stepIndex, 0);
  assert.equal(afterSelect.scenarioId, "crowdsec-block");

  const afterNext = sim.nextStep();
  assert.equal(afterNext.stepIndex, 1);

  const afterPrev = sim.prevStep();
  assert.equal(afterPrev.stepIndex, 0);

  const afterNode = sim.selectNode("restic");
  assert.equal(afterNode.selectedNodeId, "restic");

  const afterToggle = sim.toggleOption("crowdsecEnabled");
  assert.equal(afterToggle.toggles.crowdsecEnabled, false);
  assert.equal(afterToggle.nodeStatuses.crowdsec, "bypassed");
});

test("buildOrthogonalPath detours around intermediate same-row nodes and routes external links through the dedicated bus corridor", () => {
  const layout = computeTopologyLayout(DEFAULT_TOPOLOGY);
  const netbird = layout.nodeById.get("netbird");
  const caddy = layout.nodeById.get("caddy");
  const pi5 = layout.nodeById.get("pi5-monitor");
  const ntfy = layout.nodeById.get("ntfy");
  assert.ok(netbird && caddy && pi5 && ntfy);

  // netbird -> caddy skips adguard in Row 0 via bottom row gutter (never a straight line across adguard)
  const skipPath = buildOrthogonalPath(netbird, caddy, layout.nodes);
  assert.match(skipPath, /^M \S+ \S+ V \S+ H \S+ V \S+$/);

  // pi5-monitor -> ntfy travels cleanly along the corridor between hostFrame and externalFrame
  const extPath = buildOrthogonalPath(pi5, ntfy, layout.nodes);
  const corridorY = pi5.y - 9;
  assert.ok(
    extPath.includes(`V ${corridorY} H`),
    `Expected external path "${extPath}" to route via corridor y=${corridorY}`,
  );
});

import {
  DEFAULT_TOPOLOGY,
  type ServiceId,
  type TopologyConfig,
  type TopologyNodeId,
} from "./topology.ts";

export type ScenarioId =
  | "zero-port-request"
  | "crowdsec-block"
  | "container-rollback"
  | "log-flood"
  | "power-luks";

export type NodeVisualStatus =
  | "healthy"
  | "active"
  | "shielded"
  | "blocked"
  | "faulted"
  | "recovering"
  | "frozen"
  | "locked"
  | "alerting"
  | "bypassed"
  | "offline";

type HopTone = "active" | "blocked" | "fault" | "recovery" | "alert";

type OutcomeTone = "ok" | "warn" | "danger";

export interface SimulationToggles {
  readonly pi5Enabled: boolean;
  readonly journaldCapped: boolean;
  readonly crowdsecEnabled: boolean;
}

export const DEFAULT_TOGGLES: SimulationToggles = {
  pi5Enabled: false,
  journaldCapped: true,
  crowdsecEnabled: true,
};

interface ScenarioMeta {
  readonly id: ScenarioId;
  readonly serial: string;
  readonly shortLabel: string;
  readonly title: string;
  readonly summary: string;
  readonly primaryToggle: keyof SimulationToggles | null;
}

export const SCENARIOS: readonly ScenarioMeta[] = [
  {
    id: "zero-port-request",
    serial: "01",
    shortLabel: "Zero-Port Request",
    title: "Zero-Port Remote Request",
    summary:
      "Public Wi-Fi client reaches rootless Forgejo over WireGuard, split DNS, Caddy TLS, CrowdSec, and Authelia with zero open router ports.",
    primaryToggle: "crowdsecEnabled",
  },
  {
    id: "crowdsec-block",
    serial: "02",
    shortLabel: "CrowdSec Block",
    title: "CrowdSec Intrusion Drop vs. Bypass",
    summary:
      "Repeated credential probes hit Caddy. Toggle CrowdSec to compare early 403 drops against unthrottled traffic reaching Authelia and Forgejo.",
    primaryToggle: "crowdsecEnabled",
  },
  {
    id: "container-rollback",
    serial: "03",
    shortLabel: "Container Rollback",
    title: "Rootless Quadlet Fault & Auto-Rollback",
    summary:
      "Faulting Forgejo inside Podman leaves native systemd networking, DNS, proxy, and SSH online while podman-auto-update rolls the image back.",
    primaryToggle: null,
  },
  {
    id: "log-flood",
    serial: "04",
    shortLabel: "Log Flood",
    title: "Modeled PCIe AER / Runaway Log Flood",
    summary:
      "Deterministic failure model contrasting an uncapped journald flood (simulated SSD fill to 100% host freeze) against the 200M cap.",
    primaryToggle: "journaldCapped",
  },
  {
    id: "power-luks",
    serial: "05",
    shortLabel: "Power + LUKS",
    title: "Power Cut, Battery Ride-Through & LUKS Stall",
    summary:
      "The 80%-capped battery absorbs short outages, but long cuts reboot to the LUKS prompt. Toggle the planned Pi 5 node to compare alert silence vs. external ntfy delivery.",
    primaryToggle: "pi5Enabled",
  },
];

interface ActiveHop {
  readonly from: TopologyNodeId;
  readonly to: TopologyNodeId;
  readonly tone: HopTone;
  readonly label: string;
}

interface ScenarioStep {
  readonly index: number;
  readonly title: string;
  readonly summary: string;
  readonly focusNodeId: TopologyNodeId;
  readonly activeHops: readonly ActiveHop[];
  readonly nodeStatuses: Readonly<Record<string, NodeVisualStatus>>;
  readonly nodeNotes: Readonly<Record<string, string>>;
  readonly ssdFillPct: number;
  readonly ssdUsedLabel: string;
  readonly hostCoreSummary: string;
  readonly alertSummary: string;
}

export interface SimulationSnapshot {
  readonly scenarioId: ScenarioId;
  readonly scenario: ScenarioMeta;
  readonly toggles: SimulationToggles;
  readonly stepIndex: number;
  readonly stepCount: number;
  readonly currentStep: ScenarioStep;
  readonly steps: readonly ScenarioStep[];
  readonly outcomeBadge: string;
  readonly outcomeTone: OutcomeTone;
  readonly verdict: string;
  readonly ssdFillPct: number;
  readonly ssdUsedLabel: string;
  readonly ingressSummary: string;
  readonly hostCoreSummary: string;
  readonly alertSummary: string;
  readonly telemetryNotice: string | null;
  readonly nodeStatuses: Readonly<Record<string, NodeVisualStatus>>;
  readonly nodeNotes: Readonly<Record<string, string>>;
  readonly activeHops: readonly ActiveHop[];
  readonly selectedNodeId: TopologyNodeId;
  readonly availableServiceIds: readonly ServiceId[];
}

interface RawStepSpec {
  readonly title: string;
  readonly summary: string;
  readonly focusNodeId: TopologyNodeId;
  readonly activeHops: readonly ActiveHop[];
  readonly statusOverrides: Readonly<Partial<Record<TopologyNodeId, NodeVisualStatus>>>;
  readonly noteOverrides: Readonly<Partial<Record<TopologyNodeId, string>>>;
  readonly ssdFillPct: number;
  readonly ssdUsedLabel: string;
  readonly hostCoreSummary: string;
  readonly alertSummary: string;
}

interface ScenarioBuildResult {
  readonly outcomeBadge: string;
  readonly outcomeTone: OutcomeTone;
  readonly verdict: string;
  readonly ingressSummary: string;
  readonly telemetryNotice: string | null;
  readonly steps: readonly RawStepSpec[];
}

function getPresentNodeIds(config: TopologyConfig): Set<TopologyNodeId> {
  const ids = new Set<TopologyNodeId>();
  for (const b of config.boundaryNodes) {
    ids.add(b.id);
  }
  for (const s of config.services) {
    ids.add(s.id);
  }
  return ids;
}

function getHostCoreLabel(config: TopologyConfig): string {
  const layer = config.layers.find((entry) => entry.id === "host-core");
  return layer?.label ?? "Host Core";
}

function getLayerServiceIds(
  config: TopologyConfig,
  layerId: "host-core" | "workloads" | "external",
): readonly ServiceId[] {
  return config.services.filter((svc) => svc.layer === layerId).map((svc) => svc.id);
}

function buildBaseStatuses(
  config: TopologyConfig,
  toggles: SimulationToggles,
): {
  statuses: Record<string, NodeVisualStatus>;
  notes: Record<string, string>;
} {
  const statuses: Record<string, NodeVisualStatus> = {};
  const notes: Record<string, string> = {};

  for (const b of config.boundaryNodes) {
    statuses[b.id] = "healthy";
    notes[b.id] =
      b.id === "router-nat"
        ? "Zero inbound ports forwarded; outbound WireGuard tunnel active."
        : "Authorized peer on untrusted external network.";
  }

  for (const svc of config.services) {
    if (svc.id === "pi5-monitor") {
      statuses[svc.id] = toggles.pi5Enabled ? "healthy" : "offline";
      notes[svc.id] = toggles.pi5Enabled
        ? "Planned Pi 5 monitor enabled over WireGuard mesh (modeled external checks)."
        : "Single-node mode: planned Pi 5 monitor is not deployed.";
    } else if (svc.id === "crowdsec") {
      statuses[svc.id] = toggles.crowdsecEnabled ? "healthy" : "bypassed";
      notes[svc.id] = toggles.crowdsecEnabled
        ? "CrowdSec Caddy bouncer active on host core."
        : "CrowdSec bouncer disabled; proxy forwards traffic without IPS filtering.";
    } else if (svc.id === "journald") {
      statuses[svc.id] = "healthy";
      notes[svc.id] = toggles.journaldCapped
        ? "SystemMaxUse=200M ceiling enforced on the 512 GB LUKS SSD."
        : "Uncapped journal mode: runaway logs can grow until the SSD fills.";
    } else {
      statuses[svc.id] = "healthy";
      notes[svc.id] = `${svc.shortRole} online.`;
    }
  }

  return { statuses, notes };
}

function buildScenarioSpecs(
  scenarioId: ScenarioId,
  toggles: SimulationToggles,
  config: TopologyConfig,
): ScenarioBuildResult {
  const hostCoreIds = getLayerServiceIds(config, "host-core");
  const workloadIds = getLayerServiceIds(config, "workloads");
  const hostCoreCount = hostCoreIds.length;
  const hostCoreLabel = getHostCoreLabel(config);
  const hostHealthyLabel = `Healthy (${hostCoreCount}/${hostCoreCount})`;
  const defaultSsdPct = toggles.journaldCapped ? 4 : 8;
  const defaultSsdLabel = toggles.journaldCapped ? "< 200 MB (200M Cap)" : "Uncapped (No Ceiling)";

  const setMany = (
    ids: readonly ServiceId[],
    status: NodeVisualStatus,
  ): Partial<Record<TopologyNodeId, NodeVisualStatus>> => {
    const out: Partial<Record<TopologyNodeId, NodeVisualStatus>> = {};
    for (const id of ids) {
      out[id] = status;
    }
    return out;
  };

  const setManyNotes = (
    ids: readonly ServiceId[],
    note: string,
  ): Partial<Record<TopologyNodeId, string>> => {
    const out: Partial<Record<TopologyNodeId, string>> = {};
    for (const id of ids) {
      out[id] = note;
    }
    return out;
  };

  if (scenarioId === "zero-port-request") {
    const crowdsecStatus: NodeVisualStatus = toggles.crowdsecEnabled ? "active" : "bypassed";
    const crowdsecHopTone: HopTone = toggles.crowdsecEnabled ? "active" : "fault";
    const crowdsecStepSummary = toggles.crowdsecEnabled
      ? "Caddy terminates internal HTTPS and queries the CrowdSec bouncer; the clean client IP passes."
      : "Caddy terminates internal HTTPS, but CrowdSec is disabled so the intrusion check is bypassed.";

    return {
      outcomeBadge: toggles.crowdsecEnabled
        ? "REQUEST DELIVERED · 0 OPEN PORTS"
        : "DELIVERED (CROWDSEC BYPASSED)",
      outcomeTone: toggles.crowdsecEnabled ? "ok" : "warn",
      verdict: toggles.crowdsecEnabled
        ? "Encrypted WireGuard traffic traverses NAT with zero open router ports, clears CrowdSec and Authelia 2FA, and reaches rootless Forgejo."
        : "Zero-port WireGuard, split DNS, Caddy TLS, and Authelia still gate Forgejo, but the CrowdSec intrusion layer is bypassed.",
      ingressSummary: "0 Open Ports (NetBird WG)",
      telemetryNotice: null,
      steps: [
        {
          title: "Outbound WireGuard mesh dial",
          summary:
            "A laptop or phone on public Wi-Fi establishes an encrypted NetBird WireGuard tunnel (with Tailscale kept as backup) across the home router NAT with zero forwarded ports.",
          focusNodeId: "netbird",
          activeHops: [
            { from: "remote-client", to: "router-nat", tone: "active", label: "WireGuard UDP" },
            { from: "router-nat", to: "netbird", tone: "active", label: "0 open ports" },
          ],
          statusOverrides: {
            "remote-client": "active",
            "router-nat": "active",
            netbird: "active",
          },
          noteOverrides: {
            "remote-client": "Encrypted WireGuard peer active over public Wi-Fi.",
            "router-nat": "NAT traversal complete with zero open inbound router ports.",
            netbird: "Mesh tunnel authenticated and forwarding internal traffic.",
          },
          ssdFillPct: defaultSsdPct,
          ssdUsedLabel: defaultSsdLabel,
          hostCoreSummary: hostHealthyLabel,
          alertSummary: toggles.pi5Enabled ? "Host + Pi 5 Monitoring" : "Host Monitoring Active",
        },
        {
          title: "Private split DNS lookup",
          summary:
            "AdGuard Home running natively under systemd resolves git.home.arpa to the host loopback/mesh address without leaking internal names to public DNS.",
          focusNodeId: "adguard",
          activeHops: [
            { from: "remote-client", to: "router-nat", tone: "active", label: "WireGuard UDP" },
            { from: "router-nat", to: "netbird", tone: "active", label: "0 open ports" },
            { from: "netbird", to: "adguard", tone: "active", label: "Split DNS" },
          ],
          statusOverrides: {
            "remote-client": "active",
            "router-nat": "active",
            netbird: "active",
            adguard: "active",
          },
          noteOverrides: {
            adguard: "Resolved private .home.arpa route inside the mesh tunnel.",
          },
          ssdFillPct: defaultSsdPct,
          ssdUsedLabel: defaultSsdLabel,
          hostCoreSummary: hostHealthyLabel,
          alertSummary: toggles.pi5Enabled ? "Host + Pi 5 Monitoring" : "Host Monitoring Active",
        },
        {
          title: "Caddy TLS + CrowdSec check",
          summary: crowdsecStepSummary,
          focusNodeId: toggles.crowdsecEnabled ? "crowdsec" : "caddy",
          activeHops: [
            { from: "remote-client", to: "router-nat", tone: "active", label: "WireGuard UDP" },
            { from: "router-nat", to: "netbird", tone: "active", label: "0 open ports" },
            { from: "netbird", to: "adguard", tone: "active", label: "Split DNS" },
            { from: "adguard", to: "caddy", tone: "active", label: "HTTPS TLS" },
            {
              from: "caddy",
              to: "crowdsec",
              tone: crowdsecHopTone,
              label: toggles.crowdsecEnabled ? "IPS Allow" : "IPS Bypassed",
            },
          ],
          statusOverrides: {
            "remote-client": "active",
            "router-nat": "active",
            netbird: "active",
            adguard: "active",
            caddy: "active",
            crowdsec: crowdsecStatus,
          },
          noteOverrides: {
            caddy: "TLS terminated; forwarding metadata to CrowdSec bouncer.",
            crowdsec: toggles.crowdsecEnabled
              ? "Clean peer reputation confirmed; request permitted."
              : "CrowdSec toggle off: IPS decision step skipped.",
          },
          ssdFillPct: defaultSsdPct,
          ssdUsedLabel: defaultSsdLabel,
          hostCoreSummary: hostHealthyLabel,
          alertSummary: toggles.pi5Enabled ? "Host + Pi 5 Monitoring" : "Host Monitoring Active",
        },
        {
          title: "Authelia 2FA forward_auth",
          summary:
            "Caddy verifies session and second-factor state against the rootless Authelia Quadlet before forwarding any payload to Forgejo.",
          focusNodeId: "authelia",
          activeHops: [
            { from: "remote-client", to: "router-nat", tone: "active", label: "WireGuard UDP" },
            { from: "router-nat", to: "netbird", tone: "active", label: "0 open ports" },
            { from: "netbird", to: "adguard", tone: "active", label: "Split DNS" },
            { from: "adguard", to: "caddy", tone: "active", label: "HTTPS TLS" },
            {
              from: "caddy",
              to: "crowdsec",
              tone: crowdsecHopTone,
              label: toggles.crowdsecEnabled ? "IPS Allow" : "IPS Bypassed",
            },
            { from: "caddy", to: "authelia", tone: "active", label: "forward_auth 2FA" },
          ],
          statusOverrides: {
            "remote-client": "active",
            "router-nat": "active",
            netbird: "active",
            adguard: "active",
            caddy: "active",
            crowdsec: crowdsecStatus,
            authelia: "active",
          },
          noteOverrides: {
            authelia: "2FA session verified (HTTP 200 forward_auth).",
          },
          ssdFillPct: defaultSsdPct,
          ssdUsedLabel: defaultSsdLabel,
          hostCoreSummary: hostHealthyLabel,
          alertSummary: toggles.pi5Enabled ? "Host + Pi 5 Monitoring" : "Host Monitoring Active",
        },
        {
          title: "Rootless Forgejo serves request",
          summary:
            "Authenticated HTTPS traffic reaches the unprivileged Forgejo Podman Quadlet while host networking and auth remain cleanly separated.",
          focusNodeId: "forgejo",
          activeHops: [
            { from: "remote-client", to: "router-nat", tone: "active", label: "WireGuard UDP" },
            { from: "router-nat", to: "netbird", tone: "active", label: "0 open ports" },
            { from: "netbird", to: "adguard", tone: "active", label: "Split DNS" },
            { from: "adguard", to: "caddy", tone: "active", label: "HTTPS TLS" },
            {
              from: "caddy",
              to: "crowdsec",
              tone: crowdsecHopTone,
              label: toggles.crowdsecEnabled ? "IPS Allow" : "IPS Bypassed",
            },
            { from: "caddy", to: "authelia", tone: "active", label: "forward_auth 2FA" },
            { from: "authelia", to: "forgejo", tone: "active", label: "Authenticated Git" },
          ],
          statusOverrides: {
            "remote-client": "active",
            "router-nat": "active",
            netbird: "active",
            adguard: "active",
            caddy: "active",
            crowdsec: crowdsecStatus,
            authelia: "active",
            forgejo: "active",
          },
          noteOverrides: {
            forgejo: "Served private Git request inside rootless Podman Quadlet.",
          },
          ssdFillPct: defaultSsdPct,
          ssdUsedLabel: defaultSsdLabel,
          hostCoreSummary: hostHealthyLabel,
          alertSummary: toggles.pi5Enabled ? "Host + Pi 5 Monitoring" : "Host Monitoring Active",
        },
      ],
    };
  }

  if (scenarioId === "crowdsec-block") {
    if (toggles.crowdsecEnabled) {
      return {
        outcomeBadge: "DROPPED AT CADDY · 403 BAN",
        outcomeTone: "ok",
        verdict:
          "CrowdSec detects repeated probes in Caddy logs and drops the source at the proxy before requests ever touch Authelia or Forgejo.",
        ingressSummary: "Probe Dropped at Caddy",
        telemetryNotice: null,
        steps: [
          {
            title: "Repeated probe burst hits Caddy",
            summary:
              "A noisy client fires repeated credential probes and path scans through the mesh toward Caddy.",
            focusNodeId: "caddy",
            activeHops: [
              { from: "remote-client", to: "router-nat", tone: "fault", label: "Probe burst" },
              { from: "router-nat", to: "netbird", tone: "fault", label: "Mesh ingress" },
              { from: "netbird", to: "caddy", tone: "fault", label: "401/404 scan" },
            ],
            statusOverrides: {
              "remote-client": "faulted",
              netbird: "active",
              caddy: "active",
              authelia: "shielded",
              forgejo: "shielded",
            },
            noteOverrides: {
              "remote-client": "Simulating repeated credential probes and path enumeration.",
              caddy: "Access log records rapid 401/404 burst from probe source.",
            },
            ssdFillPct: defaultSsdPct,
            ssdUsedLabel: defaultSsdLabel,
            hostCoreSummary: hostHealthyLabel,
            alertSummary: "CrowdSec Parsing Logs",
          },
          {
            title: "CrowdSec evaluates behavior decision",
            summary:
              "Native systemd CrowdSec parses the Caddy access stream, matches its brute-force scenario, and pushes a ban decision to the Caddy bouncer.",
            focusNodeId: "crowdsec",
            activeHops: [
              { from: "remote-client", to: "router-nat", tone: "fault", label: "Probe burst" },
              { from: "router-nat", to: "netbird", tone: "fault", label: "Mesh ingress" },
              { from: "netbird", to: "caddy", tone: "fault", label: "401/404 scan" },
              { from: "caddy", to: "crowdsec", tone: "blocked", label: "Decision: BAN" },
            ],
            statusOverrides: {
              "remote-client": "faulted",
              netbird: "active",
              caddy: "blocked",
              crowdsec: "blocked",
              authelia: "shielded",
              forgejo: "shielded",
            },
            noteOverrides: {
              crowdsec: "Brute-force threshold exceeded; active ban pushed to Caddy bouncer.",
              caddy: "Bouncer armed to reject subsequent requests from source.",
            },
            ssdFillPct: defaultSsdPct,
            ssdUsedLabel: defaultSsdLabel,
            hostCoreSummary: hostHealthyLabel,
            alertSummary: "CrowdSec Ban Issued",
          },
          {
            title: "Traffic dropped before Authelia & Forgejo",
            summary:
              "Caddy immediately returns HTTP 403 at the host edge. Authelia and Forgejo stay shielded with zero auth-database churn, and the ban event logs inside the journald cap.",
            focusNodeId: "crowdsec",
            activeHops: [
              { from: "remote-client", to: "router-nat", tone: "fault", label: "Blocked source" },
              { from: "router-nat", to: "netbird", tone: "fault", label: "Mesh ingress" },
              { from: "netbird", to: "caddy", tone: "blocked", label: "HTTP 403 Drop" },
              { from: "caddy", to: "crowdsec", tone: "blocked", label: "Active 403 Ban" },
            ],
            statusOverrides: {
              "remote-client": "blocked",
              netbird: "healthy",
              caddy: "blocked",
              crowdsec: "blocked",
              authelia: "shielded",
              forgejo: "shielded",
              journald: "active",
            },
            noteOverrides: {
              caddy: "Dropped probe at reverse proxy (HTTP 403) before forward_auth.",
              crowdsec: "Ban enforced; downstream containers never saw the probe burst.",
              authelia: "Shielded by CrowdSec bouncer; zero login load from probe.",
              forgejo: "Shielded by CrowdSec bouncer; untouched by probe traffic.",
              journald: toggles.journaldCapped
                ? "Ban recorded safely inside the 200M journal cap."
                : "Ban recorded (uncapped journal mode).",
            },
            ssdFillPct: defaultSsdPct,
            ssdUsedLabel: defaultSsdLabel,
            hostCoreSummary: hostHealthyLabel,
            alertSummary: "Ban Logged · Apps Shielded",
          },
        ],
      };
    }

    return {
      outcomeBadge: "UNFILTERED · REACHES AUTHELIA",
      outcomeTone: "warn",
      verdict:
        "With CrowdSec disabled, repeated probes pass straight through Caddy and hit Authelia and the Forgejo login boundary.",
      ingressSummary: "CrowdSec Off (Unfiltered)",
      telemetryNotice: null,
      steps: [
        {
          title: "Probe burst passes Caddy unfiltered",
          summary:
            "Repeated credential probes arrive at Caddy while the CrowdSec bouncer is disabled, so no early drop occurs at the host proxy.",
          focusNodeId: "crowdsec",
          activeHops: [
            { from: "remote-client", to: "router-nat", tone: "fault", label: "Probe burst" },
            { from: "router-nat", to: "netbird", tone: "fault", label: "Mesh ingress" },
            { from: "netbird", to: "caddy", tone: "fault", label: "No IPS filter" },
            { from: "caddy", to: "crowdsec", tone: "fault", label: "Bypassed" },
          ],
          statusOverrides: {
            "remote-client": "faulted",
            netbird: "active",
            caddy: "active",
            crowdsec: "bypassed",
          },
          noteOverrides: {
            crowdsec: "Disabled: bouncer is off and cannot drop abusive sources.",
            caddy: "Forwarding unthrottled probe requests toward Authelia.",
          },
          ssdFillPct: defaultSsdPct,
          ssdUsedLabel: defaultSsdLabel,
          hostCoreSummary: hostHealthyLabel,
          alertSummary: "IPS Bypassed (Exposed)",
        },
        {
          title: "Authelia absorbs raw login probes",
          summary:
            "Without CrowdSec filtering at Caddy, every probe hits Authelia forward_auth directly, adding load to the authentication endpoint.",
          focusNodeId: "authelia",
          activeHops: [
            { from: "remote-client", to: "router-nat", tone: "fault", label: "Probe burst" },
            { from: "router-nat", to: "netbird", tone: "fault", label: "Mesh ingress" },
            { from: "netbird", to: "caddy", tone: "fault", label: "Unfiltered" },
            { from: "caddy", to: "authelia", tone: "fault", label: "Direct auth hits" },
          ],
          statusOverrides: {
            "remote-client": "faulted",
            caddy: "active",
            crowdsec: "bypassed",
            authelia: "faulted",
          },
          noteOverrides: {
            authelia:
              "Absorbing repeated login attempts that CrowdSec would have dropped at Caddy.",
          },
          ssdFillPct: defaultSsdPct,
          ssdUsedLabel: defaultSsdLabel,
          hostCoreSummary: hostHealthyLabel,
          alertSummary: "Auth Layer Absorbing Probes",
        },
        {
          title: "Workload boundary exposed to probe noise",
          summary:
            "Authelia still enforces 2FA, but both Authelia and the Forgejo boundary remain exposed to repeated automated traffic until CrowdSec is re-enabled.",
          focusNodeId: "forgejo",
          activeHops: [
            { from: "remote-client", to: "router-nat", tone: "fault", label: "Probe burst" },
            { from: "router-nat", to: "netbird", tone: "fault", label: "Mesh ingress" },
            { from: "netbird", to: "caddy", tone: "fault", label: "Unfiltered" },
            { from: "caddy", to: "authelia", tone: "fault", label: "Repeated 401s" },
            { from: "authelia", to: "forgejo", tone: "fault", label: "Exposed boundary" },
          ],
          statusOverrides: {
            "remote-client": "faulted",
            caddy: "active",
            crowdsec: "bypassed",
            authelia: "faulted",
            forgejo: "faulted",
          },
          noteOverrides: {
            authelia: "Enforcing 2FA, but handling unfiltered brute-force traffic.",
            forgejo: "Exposed to upstream proxy/auth retries with CrowdSec turned off.",
          },
          ssdFillPct: defaultSsdPct,
          ssdUsedLabel: defaultSsdLabel,
          hostCoreSummary: hostHealthyLabel,
          alertSummary: "Re-Enable CrowdSec Recommended",
        },
      ],
    };
  }

  if (scenarioId === "container-rollback") {
    const coreHealthyNotes = setManyNotes(
      hostCoreIds,
      `Isolated on ${hostCoreLabel}; unaffected by rootless container failure.`,
    );

    return {
      outcomeBadge: "QUADLET ROLLED BACK · CORE UP",
      outcomeTone: "ok",
      verdict:
        "A faulty Forgejo image stays contained inside rootless Podman. Native systemd networking, DNS, Caddy, CrowdSec, and SSH never drop while podman-auto-update rolls Forgejo back.",
      ingressSummary: "0 Open Ports · SSH & VPN Up",
      telemetryNotice: null,
      steps: [
        {
          title: "Bad Forgejo container update fails health check",
          summary:
            "An automated image update faults rootless Forgejo inside the Podman Quadlets layer and crashes on startup.",
          focusNodeId: "forgejo",
          activeHops: [{ from: "caddy", to: "forgejo", tone: "fault", label: "502 unhealthy" }],
          statusOverrides: {
            ...setMany(hostCoreIds, "healthy"),
            ...(toggles.crowdsecEnabled ? {} : { crowdsec: "bypassed" }),
            forgejo: "faulted",
            caddy: "active",
          },
          noteOverrides: {
            ...coreHealthyNotes,
            forgejo: "New container image failed readiness check inside rootless Podman.",
            caddy: "Returning 502 for Forgejo only; all other routes and host access stay online.",
          },
          ssdFillPct: defaultSsdPct,
          ssdUsedLabel: defaultSsdLabel,
          hostCoreSummary: hostHealthyLabel,
          alertSummary: "Quadlet Health Check Failed",
        },
        {
          title: "Native systemd core stays isolated and reachable",
          summary: `Because NetBird, AdGuard Home, Caddy, CrowdSec, and SSH run on ${hostCoreLabel} instead of inside Podman, remote admin access stays unbroken and crash logs route to journald.`,
          focusNodeId: "netbird",
          activeHops: [
            { from: "forgejo", to: "journald", tone: "active", label: "Container logs" },
            { from: "router-nat", to: "netbird", tone: "active", label: "SSH / VPN intact" },
          ],
          statusOverrides: {
            ...setMany(hostCoreIds, "healthy"),
            ...(toggles.crowdsecEnabled ? {} : { crowdsec: "bypassed" }),
            netbird: "active",
            journald: "active",
            forgejo: "faulted",
          },
          noteOverrides: {
            ...coreHealthyNotes,
            netbird: "Remote WireGuard and SSH stay fully reachable during container failure.",
            journald: toggles.journaldCapped
              ? "Captured Forgejo crash output inside the 200M host log cap."
              : "Captured Forgejo crash output (uncapped journal).",
            forgejo: "Isolated fault; waiting for podman-auto-update rollback.",
          },
          ssdFillPct: defaultSsdPct,
          ssdUsedLabel: defaultSsdLabel,
          hostCoreSummary: hostHealthyLabel,
          alertSummary: "Core Intact · Crash Logged",
        },
        {
          title: "podman-auto-update rolls image back",
          summary:
            "systemd triggers podman-auto-update rollback to the previous known-good digest without manual intervention or host reboot.",
          focusNodeId: "forgejo",
          activeHops: [
            { from: "journald", to: "forgejo", tone: "recovery", label: "Quadlet rollback" },
          ],
          statusOverrides: {
            ...setMany(hostCoreIds, "healthy"),
            ...(toggles.crowdsecEnabled ? {} : { crowdsec: "bypassed" }),
            forgejo: "recovering",
          },
          noteOverrides: {
            ...coreHealthyNotes,
            forgejo: "Rolling back rootless Podman Quadlet to previous verified image digest.",
          },
          ssdFillPct: defaultSsdPct,
          ssdUsedLabel: defaultSsdLabel,
          hostCoreSummary: hostHealthyLabel,
          alertSummary: "Rollback In Progress",
        },
        {
          title: "Forgejo restored behind Caddy & Authelia",
          summary:
            "The rolled-back Forgejo container passes health checks and resumes serving private Git traffic behind Caddy and Authelia.",
          focusNodeId: "forgejo",
          activeHops: [
            { from: "caddy", to: "authelia", tone: "recovery", label: "forward_auth OK" },
            { from: "authelia", to: "forgejo", tone: "recovery", label: "Service restored" },
          ],
          statusOverrides: {
            ...setMany(hostCoreIds, "healthy"),
            ...(toggles.crowdsecEnabled ? {} : { crowdsec: "bypassed" }),
            caddy: "active",
            authelia: "active",
            forgejo: "healthy",
          },
          noteOverrides: {
            ...coreHealthyNotes,
            forgejo: "Healthy on rolled-back image; zero host networking downtime occurred.",
          },
          ssdFillPct: defaultSsdPct,
          ssdUsedLabel: defaultSsdLabel,
          hostCoreSummary: hostHealthyLabel,
          alertSummary: "Recovered · Zero Core Downtime",
        },
      ],
    };
  }

  if (scenarioId === "log-flood") {
    const modelNotice =
      "Deterministic failure model only: PCIe AER / ASPM root cause and live EliteBook SSD metrics remain TBD until measured post-install.";

    if (toggles.journaldCapped) {
      return {
        outcomeBadge: "CLAMPED AT 200 MB · HOST LIVE",
        outcomeTone: "ok",
        verdict:
          "With SystemMaxUse=200M enforced, a modeled runaway PCIe AER log flood rotates cleanly at 200 MB (0.04% of the 512 GB SSD) so SSH, NetBird, and workloads stay live.",
        ingressSummary: "0 Open Ports · SSH Available",
        telemetryNotice: modelNotice,
        steps: [
          {
            title: "Modeled PCIe AER error storm begins",
            summary:
              "Repeated kernel error messages surge into journald at high frequency (modeled scenario based on the unconfirmed EliteBook ASPM hypothesis).",
            focusNodeId: "journald",
            activeHops: [
              { from: "journald", to: "beszel", tone: "active", label: "Log write spike" },
            ],
            statusOverrides: {
              journald: "active",
              beszel: "active",
            },
            noteOverrides: {
              journald: "High-rate kernel log flood entering systemd-journald.",
              beszel: "Host agent continues reporting disk usage safely.",
            },
            ssdFillPct: 12,
            ssdUsedLabel: "145 MB / 200 MB Cap",
            hostCoreSummary: hostHealthyLabel,
            alertSummary: "Log Spike Detected",
          },
          {
            title: "journald enforces 200M ceiling",
            summary:
              "SystemMaxUse=200M rotates oldest journal segments as new errors arrive, clamping total log footprint at 200 MB on the 512 GB LUKS SSD.",
            focusNodeId: "journald",
            activeHops: [
              { from: "journald", to: "restic", tone: "recovery", label: "200M rotation cap" },
            ],
            statusOverrides: {
              journald: "recovering",
              restic: "healthy",
            },
            noteOverrides: {
              journald: "Clamped at 200 MB (0.04% of 512 GB SSD); old segments rotated.",
              restic: "Free disk space preserved; backup snapshots unaffected.",
            },
            ssdFillPct: 16,
            ssdUsedLabel: "200 MB / 512 GB (Clamped)",
            hostCoreSummary: hostHealthyLabel,
            alertSummary: "200M Ceiling Holding",
          },
          {
            title: "Host stays responsive for dmesg triage",
            summary:
              "Because the single SSD never fills, NetBird, SSH, Caddy, and all rootless Podman Quadlets stay healthy so dmesg and journalctl can isolate pcie_aspm=off vs. pci=noaer.",
            focusNodeId: "netbird",
            activeHops: [
              { from: "remote-client", to: "router-nat", tone: "recovery", label: "SSH triage" },
              { from: "router-nat", to: "netbird", tone: "recovery", label: "Host reachable" },
              { from: "netbird", to: "journald", tone: "recovery", label: "journalctl inspect" },
            ],
            statusOverrides: {
              ...setMany(hostCoreIds, "healthy"),
              ...setMany(workloadIds, "healthy"),
              ...(toggles.crowdsecEnabled ? {} : { crowdsec: "bypassed" }),
              netbird: "active",
              journald: "recovering",
            },
            noteOverrides: {
              journald: "Clamped safely at 200 MB; zero filesystem exhaustion.",
              netbird: "Remote SSH over WireGuard stays live for kernel flag triage.",
            },
            ssdFillPct: 16,
            ssdUsedLabel: "200 MB / 512 GB (Clamped)",
            hostCoreSummary: hostHealthyLabel,
            alertSummary: "Host Healthy · Triage Ready",
          },
        ],
      };
    }

    return {
      outcomeBadge: "100% SSD FILL · HOST FREEZE",
      outcomeTone: "danger",
      verdict:
        "With journald uncapped, the modeled log flood exhausts the single 512 GB LUKS SSD to 100%, freezing host services and containers until a hard reboot.",
      ingressSummary: "Unreachable (Host Frozen)",
      telemetryNotice: modelNotice,
      steps: [
        {
          title: "Modeled log flood grows unchecked",
          summary:
            "Without a 200M journald cap, runaway kernel error writes expand continuously across the shared 512 GB root filesystem.",
          focusNodeId: "journald",
          activeHops: [
            { from: "journald", to: "restic", tone: "fault", label: "Unbounded writes" },
          ],
          statusOverrides: {
            journald: "faulted",
            beszel: "active",
          },
          noteOverrides: {
            journald: "No cap configured; simulated journal growth climbing rapidly.",
          },
          ssdFillPct: 68,
          ssdUsedLabel: "348 GB / 512 GB (Modeled)",
          hostCoreSummary: "Degraded (High Disk I/O)",
          alertSummary: "Disk Pressure Rising",
        },
        {
          title: "Shared 512 GB LUKS SSD hits 100%",
          summary:
            "Simulated disk usage reaches 100% full. Databases, Podman Quadlets, and systemd state files fail writes simultaneously.",
          focusNodeId: "journald",
          activeHops: [
            { from: "journald", to: "caddy", tone: "fault", label: "ENOSPC" },
            { from: "journald", to: "authelia", tone: "fault", label: "SQLite write fail" },
          ],
          statusOverrides: {
            ...setMany(workloadIds, "faulted"),
            journald: "frozen",
            caddy: "faulted",
            restic: "faulted",
          },
          noteOverrides: {
            journald: "Modeled 512 GB SSD reached 100%; filesystem writes failing.",
            authelia: "SQLite writes blocked by full root partition.",
          },
          ssdFillPct: 100,
          ssdUsedLabel: "512 GB / 512 GB (100% Full)",
          hostCoreSummary: "Failing (ENOSPC)",
          alertSummary: "Write Failures Across Host",
        },
        {
          title: "Host freeze requires hard reboot",
          summary:
            "The EliteBook locks up across both systemd core and Podman workloads. Recovering requires a hard power cycle, which then stalls at the LUKS passphrase prompt.",
          focusNodeId: "journald",
          activeHops: toggles.pi5Enabled
            ? [
                { from: "pi5-monitor", to: "netbird", tone: "alert", label: "Probe timeout" },
                { from: "pi5-monitor", to: "ntfy", tone: "alert", label: "External ntfy alert" },
              ]
            : [
                {
                  from: "remote-client",
                  to: "router-nat",
                  tone: "fault",
                  label: "Host unreachable",
                },
              ],
          statusOverrides: {
            ...setMany(hostCoreIds, "frozen"),
            ...setMany(workloadIds, "frozen"),
            ...(toggles.pi5Enabled ? { "pi5-monitor": "alerting" } : {}),
          },
          noteOverrides: {
            ...setManyNotes(
              hostCoreIds,
              "Frozen after modeled 100% SSD exhaustion; hard reboot required.",
            ),
            ...setManyNotes(workloadIds, "Frozen with host filesystem at 100% fill."),
            ...(toggles.pi5Enabled
              ? {
                  "pi5-monitor":
                    "External Pi 5 detects missed EliteBook probes and fires an ntfy alert.",
                }
              : {}),
          },
          ssdFillPct: 100,
          ssdUsedLabel: "512 GB / 512 GB (100% Freeze)",
          hostCoreSummary: "Host Frozen (Hard Reboot)",
          alertSummary: toggles.pi5Enabled ? "Pi 5 -> ntfy Alert Sent" : "Silent (Host Frozen)",
        },
      ],
    };
  }

  // Scenario 5: power-luks
  const hostMonitoringNames = ["Beszel", "Uptime Kuma", "ntfy"].filter((label) => {
    if (label === "Beszel") return config.services.some((s) => s.id === "beszel");
    if (label === "Uptime Kuma") return config.services.some((s) => s.id === "uptime-kuma");
    return config.services.some((s) => s.id === "ntfy");
  });
  const localMonitorPhrase =
    hostMonitoringNames.length > 0 ? hostMonitoringNames.join(", ") : "host-local monitors";

  const luksNotice =
    "Modeled outage sequence: actual EliteBook battery runtime under load remains TBD until measured post-install.";

  return {
    outcomeBadge: toggles.pi5Enabled
      ? "LUKS STALL · PI 5 NTFY ALERT"
      : "LUKS STALL · ALERTS SILENT",
    outcomeTone: toggles.pi5Enabled ? "warn" : "danger",
    verdict: toggles.pi5Enabled
      ? "The 80%-capped battery rides out short cuts, then a prolonged outage stalls at the LUKS prompt. The planned Pi 5 detects the silent host over WireGuard and fires an external ntfy alert."
      : `The 80%-capped battery rides out short cuts, then a prolonged outage stalls at the LUKS prompt. Because ${localMonitorPhrase} died on the same laptop, alerts go completely silent.`,
    ingressSummary: "Stalled at Pre-Boot LUKS",
    telemetryNotice: luksNotice,
    steps: [
      {
        title: "Wall AC power cut; 80%-capped battery engages",
        summary:
          "Mains power drops. The HP EliteBook internal battery (capped at 80% in BIOS to reduce cell wear) takes over seamlessly with zero service interruption.",
        focusNodeId: "netbird",
        activeHops: [
          { from: "router-nat", to: "netbird", tone: "active", label: "On battery" },
          { from: "caddy", to: "forgejo", tone: "active", label: "Services online" },
        ],
        statusOverrides: {
          ...setMany(hostCoreIds, "healthy"),
          ...setMany(workloadIds, "healthy"),
          ...(toggles.crowdsecEnabled ? {} : { crowdsec: "bypassed" }),
          netbird: "active",
        },
        noteOverrides: {
          netbird: "Short outage absorbed by internal 80%-capped laptop battery.",
        },
        ssdFillPct: defaultSsdPct,
        ssdUsedLabel: defaultSsdLabel,
        hostCoreSummary: `${hostHealthyLabel} · Battery`,
        alertSummary: "Short Outage Ride-Through",
      },
      {
        title: "Prolonged outage drains battery and shuts host down",
        summary:
          "Extended power loss empties the battery. The host powers off cleanly; once AC returns, firmware boots only as far as full-disk encryption.",
        focusNodeId: "journald",
        activeHops: [
          { from: "remote-client", to: "router-nat", tone: "fault", label: "Tunnel dropped" },
        ],
        statusOverrides: {
          ...setMany(hostCoreIds, "offline"),
          ...setMany(workloadIds, "offline"),
          ...(toggles.pi5Enabled ? { "pi5-monitor": "active" } : {}),
        },
        noteOverrides: {
          ...setManyNotes(
            hostCoreIds,
            "Powered down after prolonged outage exceeded battery hold.",
          ),
          ...setManyNotes(workloadIds, "Containers stopped cleanly during battery shutdown."),
          ...(toggles.pi5Enabled
            ? { "pi5-monitor": "External Pi 5 notes first missed heartbeat from EliteBook." }
            : {}),
        },
        ssdFillPct: defaultSsdPct,
        ssdUsedLabel: defaultSsdLabel,
        hostCoreSummary: "Powered Down (Battery Empty)",
        alertSummary: toggles.pi5Enabled ? "Pi 5 Checking Heartbeat" : "Host Going Dark",
      },
      {
        title: "Reboot halts at full-disk LUKS passphrase prompt",
        summary:
          "Power returns, but Debian 13.8 halts at the pre-boot LUKS unlock prompt. Neither systemd networking nor rootless Podman can start without physical or future remote unlock.",
        focusNodeId: "caddy",
        activeHops: [
          { from: "remote-client", to: "router-nat", tone: "fault", label: "No WireGuard peer" },
        ],
        statusOverrides: {
          ...setMany(hostCoreIds, "locked"),
          ...setMany(workloadIds, "locked"),
          ...(toggles.pi5Enabled ? { "pi5-monitor": "active" } : {}),
        },
        noteOverrides: {
          ...setManyNotes(
            hostCoreIds,
            "Locked at pre-boot LUKS prompt; systemd has not started yet.",
          ),
          ...setManyNotes(
            workloadIds,
            "Locked at pre-boot LUKS prompt; rootless Podman cannot boot.",
          ),
          ...(toggles.pi5Enabled
            ? { "pi5-monitor": "Consecutive WireGuard health probes timed out." }
            : {}),
        },
        ssdFillPct: defaultSsdPct,
        ssdUsedLabel: defaultSsdLabel,
        hostCoreSummary: "Locked (LUKS Prompt)",
        alertSummary: toggles.pi5Enabled ? "Heartbeat Timeout" : "Local Monitors Offline",
      },
      {
        title: toggles.pi5Enabled
          ? "Planned Pi 5 fires external ntfy outage alert"
          : "Single-node blind spot: alerts go silent",
        summary: toggles.pi5Enabled
          ? "Running independently on the same WireGuard mesh, the planned Raspberry Pi 5 (16 GB) detects the stalled EliteBook and sends an external ntfy push notification."
          : `Because ${localMonitorPhrase} live on the same HP EliteBook, monitoring died with the host and no outage notification is ever sent.`,
        focusNodeId: toggles.pi5Enabled ? "pi5-monitor" : "ntfy",
        activeHops: toggles.pi5Enabled
          ? [
              { from: "pi5-monitor", to: "netbird", tone: "alert", label: "Host unreachable" },
              { from: "pi5-monitor", to: "ntfy", tone: "alert", label: "External ntfy alert" },
            ]
          : [
              {
                from: "remote-client",
                to: "router-nat",
                tone: "fault",
                label: "No alert received",
              },
            ],
        statusOverrides: {
          ...setMany(hostCoreIds, "locked"),
          ...setMany(workloadIds, "locked"),
          ...(toggles.pi5Enabled ? { "pi5-monitor": "alerting" } : {}),
        },
        noteOverrides: {
          ...setManyNotes(
            hostCoreIds,
            "Waiting at LUKS passphrase prompt (requires local/KVM unlock).",
          ),
          ...setManyNotes(
            workloadIds,
            toggles.pi5Enabled
              ? "Host workload stopped at LUKS; external Pi 5 notified operator."
              : "Offline with host; single-node monitoring cannot report its own stall.",
          ),
          ...(toggles.pi5Enabled
            ? {
                "pi5-monitor":
                  "External Prometheus/probe detected missed heartbeats and fired an ntfy alert.",
              }
            : {}),
        },
        ssdFillPct: defaultSsdPct,
        ssdUsedLabel: defaultSsdLabel,
        hostCoreSummary: "Locked (LUKS Prompt)",
        alertSummary: toggles.pi5Enabled
          ? "Pi 5 -> ntfy Alert Sent"
          : "Silent (Single-Node Blind Spot)",
      },
    ],
  };
}

export function evaluateScenario(
  scenarioId: ScenarioId,
  toggles: SimulationToggles = DEFAULT_TOGGLES,
  config: TopologyConfig = DEFAULT_TOPOLOGY,
  stepIndex?: number,
  selectedNodeId?: TopologyNodeId,
): SimulationSnapshot {
  const scenario = SCENARIOS.find((item) => item.id === scenarioId) ?? SCENARIOS[0];
  if (!scenario) {
    throw new Error("SCENARIOS must contain at least one scenario definition.");
  }

  const presentIds = getPresentNodeIds(config);
  const availableServiceIds = config.services.map((svc) => svc.id);
  const fallbackNodeId: TopologyNodeId =
    availableServiceIds[0] ?? config.boundaryNodes[0]?.id ?? "remote-client";

  const built = buildScenarioSpecs(scenario.id, toggles, config);
  const base = buildBaseStatuses(config, toggles);

  const steps: ScenarioStep[] = built.steps.map((raw, index) => {
    const nodeStatuses: Record<string, NodeVisualStatus> = { ...base.statuses };
    const nodeNotes: Record<string, string> = { ...base.notes };

    for (const [id, status] of Object.entries(raw.statusOverrides)) {
      if (status && presentIds.has(id as TopologyNodeId)) {
        nodeStatuses[id] = status;
      }
    }

    for (const [id, note] of Object.entries(raw.noteOverrides)) {
      if (note && presentIds.has(id as TopologyNodeId)) {
        nodeNotes[id] = note;
      }
    }

    const activeHops = raw.activeHops.filter(
      (hop) => presentIds.has(hop.from) && presentIds.has(hop.to),
    );

    const focusNodeId = presentIds.has(raw.focusNodeId) ? raw.focusNodeId : fallbackNodeId;

    return {
      index,
      title: raw.title,
      summary: raw.summary,
      focusNodeId,
      activeHops,
      nodeStatuses,
      nodeNotes,
      ssdFillPct: raw.ssdFillPct,
      ssdUsedLabel: raw.ssdUsedLabel,
      hostCoreSummary: raw.hostCoreSummary,
      alertSummary: raw.alertSummary,
    };
  });

  const lastIndex = Math.max(0, steps.length - 1);
  const clampedStepIndex =
    stepIndex === undefined ? lastIndex : Math.max(0, Math.min(lastIndex, Math.trunc(stepIndex)));
  const currentStep = steps[clampedStepIndex] ?? steps[0];
  if (!currentStep) {
    throw new Error(`Scenario "${scenario.id}" produced zero steps.`);
  }

  const resolvedSelectedNode =
    selectedNodeId && presentIds.has(selectedNodeId) ? selectedNodeId : currentStep.focusNodeId;

  return {
    scenarioId: scenario.id,
    scenario,
    toggles: { ...toggles },
    stepIndex: clampedStepIndex,
    stepCount: steps.length,
    currentStep,
    steps,
    outcomeBadge: built.outcomeBadge,
    outcomeTone: built.outcomeTone,
    verdict: built.verdict,
    ssdFillPct: currentStep.ssdFillPct,
    ssdUsedLabel: currentStep.ssdUsedLabel,
    ingressSummary: built.ingressSummary,
    hostCoreSummary: currentStep.hostCoreSummary,
    alertSummary: currentStep.alertSummary,
    telemetryNotice: built.telemetryNotice,
    nodeStatuses: currentStep.nodeStatuses,
    nodeNotes: currentStep.nodeNotes,
    activeHops: currentStep.activeHops,
    selectedNodeId: resolvedSelectedNode,
    availableServiceIds,
  };
}

interface DebianServerSim {
  getSnapshot: () => SimulationSnapshot;
  selectScenario: (scenarioId: ScenarioId, startAtFirstStep?: boolean) => SimulationSnapshot;
  setToggle: (key: keyof SimulationToggles, value: boolean) => SimulationSnapshot;
  toggleOption: (key: keyof SimulationToggles) => SimulationSnapshot;
  setStep: (stepIndex: number) => SimulationSnapshot;
  nextStep: () => SimulationSnapshot;
  prevStep: () => SimulationSnapshot;
  selectNode: (nodeId: TopologyNodeId) => SimulationSnapshot;
}

export function createDebianServerSim(
  config: TopologyConfig = DEFAULT_TOPOLOGY,
  initialScenario: ScenarioId = "zero-port-request",
  initialToggles: Partial<SimulationToggles> = {},
): DebianServerSim {
  let scenarioId: ScenarioId = initialScenario;
  let toggles: SimulationToggles = {
    ...DEFAULT_TOGGLES,
    ...initialToggles,
  };
  let stepIndex: number | undefined;
  let selectedNodeId: TopologyNodeId | undefined;

  const compute = (): SimulationSnapshot => {
    const snap = evaluateScenario(scenarioId, toggles, config, stepIndex, selectedNodeId);
    stepIndex = snap.stepIndex;
    selectedNodeId = snap.selectedNodeId;
    return snap;
  };

  return {
    getSnapshot: () => compute(),
    selectScenario: (nextScenarioId: ScenarioId, startAtFirstStep = false) => {
      scenarioId = nextScenarioId;
      stepIndex = startAtFirstStep ? 0 : undefined;
      selectedNodeId = undefined;
      return compute();
    },
    setToggle: (key: keyof SimulationToggles, value: boolean) => {
      toggles = { ...toggles, [key]: value };
      stepIndex = undefined;
      selectedNodeId = undefined;
      return compute();
    },
    toggleOption: (key: keyof SimulationToggles) => {
      toggles = { ...toggles, [key]: !toggles[key] };
      stepIndex = undefined;
      selectedNodeId = undefined;
      return compute();
    },
    setStep: (nextStep: number) => {
      stepIndex = nextStep;
      selectedNodeId = undefined;
      return compute();
    },
    nextStep: () => {
      const curr = compute();
      stepIndex = curr.stepIndex < curr.stepCount - 1 ? curr.stepIndex + 1 : 0;
      selectedNodeId = undefined;
      return compute();
    },
    prevStep: () => {
      const curr = compute();
      stepIndex = curr.stepIndex > 0 ? curr.stepIndex - 1 : curr.stepCount - 1;
      selectedNodeId = undefined;
      return compute();
    },
    selectNode: (nodeId: TopologyNodeId) => {
      selectedNodeId = nodeId;
      return compute();
    },
  };
}

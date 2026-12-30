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
type StatusMap = Readonly<Partial<Record<TopologyNodeId, NodeVisualStatus>>>;
type NoteMap = Readonly<Partial<Record<TopologyNodeId, string>>>;
type HopSpec = `${TopologyNodeId}>${TopologyNodeId}`;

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
}

export const SCENARIOS: readonly ScenarioMeta[] = [
  {
    id: "zero-port-request",
    serial: "01",
    shortLabel: "Zero-Port Request",
    title: "Zero-Port Remote Request",
  },
  {
    id: "crowdsec-block",
    serial: "02",
    shortLabel: "CrowdSec Block",
    title: "CrowdSec Drop vs. Bypass",
  },
  {
    id: "container-rollback",
    serial: "03",
    shortLabel: "Container Rollback",
    title: "Rootless Quadlet Rollback",
  },
  { id: "log-flood", serial: "04", shortLabel: "Log Flood", title: "Modeled PCIe AER / Log Flood" },
  { id: "power-luks", serial: "05", shortLabel: "Power + LUKS", title: "Power Cut & LUKS Stall" },
];

interface ActiveHop {
  readonly from: TopologyNodeId;
  readonly to: TopologyNodeId;
  readonly tone: HopTone;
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

interface StepInput {
  readonly title: string;
  readonly summary: string;
  readonly focusNodeId: TopologyNodeId;
  readonly activeHops: readonly ActiveHop[];
  readonly statuses: StatusMap;
  readonly notes: NoteMap;
  readonly ssdPct?: number;
  readonly ssdLabel?: string;
  readonly host?: string;
  readonly alert?: string;
}

interface ScenarioSpec {
  readonly outcomeBadge: string;
  readonly outcomeTone: OutcomeTone;
  readonly verdict: string;
  readonly ingressSummary: string;
  readonly telemetryNotice: string | null;
  readonly steps: readonly StepInput[];
}

const hops = (tone: HopTone, ...specs: HopSpec[]): ActiveHop[] =>
  specs.map((spec) => {
    const [from, to] = spec.split(">") as [TopologyNodeId, TopologyNodeId];
    return { from, to, tone };
  });

const fill = <T>(ids: readonly TopologyNodeId[], v: T): Partial<Record<TopologyNodeId, T>> =>
  Object.fromEntries(ids.map((id) => [id, v]));

const activeOf = (edges: readonly ActiveHop[], ov: StatusMap = {}): StatusMap => {
  const out: Partial<Record<TopologyNodeId, NodeVisualStatus>> = {};
  for (const e of edges) {
    out[e.from] = "active";
    out[e.to] = "active";
  }
  return { ...out, ...ov };
};

const st = (
  title: string,
  summary: string,
  focusNodeId: TopologyNodeId,
  activeHops: readonly ActiveHop[],
  statuses: StatusMap,
  notes: NoteMap,
  extra?: Pick<StepInput, "ssdPct" | "ssdLabel" | "host" | "alert">,
): StepInput => ({ title, summary, focusNodeId, activeHops, statuses, notes, ...extra });

function buildBaseStatuses(config: TopologyConfig, t: SimulationToggles) {
  const statuses: Record<string, NodeVisualStatus> = {};
  const notes: Record<string, string> = {};
  for (const b of config.boundaryNodes) {
    statuses[b.id] = "healthy";
    notes[b.id] =
      b.id === "router-nat"
        ? "Zero inbound ports forwarded; outbound WireGuard active."
        : "Authorized peer on untrusted network.";
  }
  for (const s of config.services) {
    statuses[s.id] =
      s.id === "pi5-monitor"
        ? t.pi5Enabled
          ? "healthy"
          : "offline"
        : s.id === "crowdsec" && !t.crowdsecEnabled
          ? "bypassed"
          : "healthy";
    notes[s.id] =
      s.id === "pi5-monitor"
        ? t.pi5Enabled
          ? "Planned Pi 5 linked over WireGuard (modeled checks)."
          : "Single-node baseline: planned Pi 5 not deployed."
        : s.id === "crowdsec"
          ? t.crowdsecEnabled
            ? "CrowdSec Caddy bouncer active on host core."
            : "CrowdSec disabled; Caddy forwards unfiltered traffic."
          : s.id === "journald"
            ? t.journaldCapped
              ? "SystemMaxUse=200M enforced on the 512 GB LUKS SSD."
              : "Uncapped journal mode: runaway logs can fill the SSD."
            : `${s.shortRole} online.`;
  }
  return { statuses, notes };
}

function buildScenarioSpec(
  id: ScenarioId,
  t: SimulationToggles,
  config: TopologyConfig,
): ScenarioSpec {
  const coreIds = config.services.filter((s) => s.layer === "host-core").map((s) => s.id);
  const workIds = config.services.filter((s) => s.layer === "workloads").map((s) => s.id);
  const hostLabel = config.layers.find((l) => l.id === "host-core")?.label ?? "Host Core";
  const hostOk = `Healthy (${coreIds.length}/${coreIds.length})`;
  const csOff: StatusMap = t.crowdsecEnabled ? {} : { crowdsec: "bypassed" };
  const allHost = (s: NodeVisualStatus): StatusMap => ({
    ...fill(coreIds, s),
    ...fill(workIds, s),
  });
  const hostDown = (
    s: NodeVisualStatus,
    cNote: string,
    wNote: string,
    pi5?: readonly [NodeVisualStatus, string],
  ): [StatusMap, NoteMap] => [
    { ...allHost(s), ...(t.pi5Enabled && pi5 ? { "pi5-monitor": pi5[0] } : {}) },
    {
      ...fill(coreIds, cNote),
      ...fill(workIds, wNote),
      ...(t.pi5Enabled && pi5 ? { "pi5-monitor": pi5[1] } : {}),
    },
  ];

  if (id === "zero-port-request") {
    const chain = [
      ...hops(
        "active",
        "remote-client>router-nat",
        "router-nat>netbird",
        "netbird>adguard",
        "adguard>caddy",
      ),
      ...hops(t.crowdsecEnabled ? "active" : "fault", "caddy>crowdsec"),
      ...hops("active", "caddy>authelia", "authelia>forgejo"),
    ];
    return {
      outcomeBadge: t.crowdsecEnabled
        ? "REQUEST DELIVERED · 0 OPEN PORTS"
        : "DELIVERED (CROWDSEC BYPASSED)",
      outcomeTone: t.crowdsecEnabled ? "ok" : "warn",
      verdict: t.crowdsecEnabled
        ? "WireGuard crosses NAT with zero open ports, clears CrowdSec and Authelia 2FA, and reaches rootless Forgejo."
        : "WireGuard, split DNS, Caddy TLS, and Authelia still gate Forgejo, but CrowdSec IPS filtering is bypassed.",
      ingressSummary: "0 Open Ports (NetBird)",
      telemetryNotice: null,
      steps: [
        st(
          "Outbound WireGuard mesh dial",
          "Remote client dials an encrypted NetBird tunnel (Tailscale backup) across NAT with zero open ports.",
          "netbird",
          chain.slice(0, 2),
          activeOf(chain.slice(0, 2)),
          { "router-nat": "Zero inbound ports open.", netbird: "Mesh tunnel authenticated." },
        ),
        st(
          "Private split DNS lookup",
          "Native AdGuard Home resolves git.home.arpa inside the mesh without leaking internal names.",
          "adguard",
          chain.slice(0, 3),
          activeOf(chain.slice(0, 3)),
          { adguard: "Resolved private .home.arpa route." },
        ),
        st(
          "Caddy TLS + CrowdSec check",
          t.crowdsecEnabled
            ? "Caddy terminates internal HTTPS and checks the CrowdSec bouncer; clean IP passes."
            : "Caddy terminates internal HTTPS, but CrowdSec is disabled so the IPS check is skipped.",
          t.crowdsecEnabled ? "crowdsec" : "caddy",
          chain.slice(0, 5),
          activeOf(chain.slice(0, 5), csOff),
          {
            caddy: "TLS terminated.",
            crowdsec: t.crowdsecEnabled ? "Clean peer allowed." : "CrowdSec off: IPS skipped.",
          },
        ),
        st(
          "Authelia 2FA forward_auth",
          "Caddy verifies session and 2FA against the rootless Authelia Quadlet before forwarding to Forgejo.",
          "authelia",
          chain.slice(0, 6),
          activeOf(chain.slice(0, 6), csOff),
          { authelia: "2FA verified (HTTP 200 forward_auth)." },
        ),
        st(
          "Rootless Forgejo serves request",
          "Authenticated HTTPS reaches unprivileged Forgejo while host networking stays isolated.",
          "forgejo",
          chain,
          activeOf(chain, csOff),
          { forgejo: "Served private Git request inside rootless Podman Quadlet." },
        ),
      ],
    };
  }

  if (id === "crowdsec-block") {
    const pre = hops("fault", "remote-client>router-nat", "router-nat>netbird");
    if (t.crowdsecEnabled) {
      const sh: StatusMap = { authelia: "shielded", forgejo: "shielded" };
      return {
        outcomeBadge: "DROPPED AT CADDY · 403 BAN",
        outcomeTone: "ok",
        verdict:
          "CrowdSec spots repeated probes in Caddy logs and drops the source with HTTP 403 before requests hit Authelia or Forgejo.",
        ingressSummary: "Probe Dropped at Caddy",
        telemetryNotice: null,
        steps: [
          st(
            "Repeated probe burst hits Caddy",
            "A noisy client fires repeated credential probes and path scans toward Caddy.",
            "caddy",
            [...pre, ...hops("fault", "netbird>caddy")],
            { "remote-client": "faulted", netbird: "active", caddy: "active", ...sh },
            { caddy: "Access log sees rapid 401/404s." },
            { alert: "CrowdSec Parsing Logs" },
          ),
          st(
            "CrowdSec issues ban decision",
            "Native CrowdSec matches its brute-force scenario and pushes an active ban to Caddy.",
            "crowdsec",
            [...pre, ...hops("fault", "netbird>caddy"), ...hops("blocked", "caddy>crowdsec")],
            {
              "remote-client": "faulted",
              netbird: "active",
              caddy: "blocked",
              crowdsec: "blocked",
              ...sh,
            },
            { crowdsec: "Threshold exceeded; ban pushed to Caddy.", caddy: "Bouncer armed." },
            { alert: "CrowdSec Ban Issued" },
          ),
          st(
            "Traffic dropped before Authelia & Forgejo",
            "Caddy returns HTTP 403 at the host edge; Authelia and Forgejo stay shielded with zero auth load.",
            "crowdsec",
            [...pre, ...hops("blocked", "netbird>caddy", "caddy>crowdsec")],
            {
              "remote-client": "blocked",
              caddy: "blocked",
              crowdsec: "blocked",
              journald: "active",
              ...sh,
            },
            {
              caddy: "Dropped probe (HTTP 403).",
              crowdsec: "Ban enforced; apps shielded.",
              authelia: "Shielded; zero login load.",
              forgejo: "Shielded from probe burst.",
            },
            { alert: "Ban Logged · Shielded" },
          ),
        ],
      };
    }
    const off: StatusMap = { "remote-client": "faulted", caddy: "active", crowdsec: "bypassed" };
    return {
      outcomeBadge: "UNFILTERED · REACHES AUTHELIA",
      outcomeTone: "warn",
      verdict:
        "With CrowdSec disabled, repeated probes pass straight through Caddy and hit Authelia and the Forgejo login boundary.",
      ingressSummary: "CrowdSec Off (Unfiltered)",
      telemetryNotice: null,
      steps: [
        st(
          "Probe burst passes Caddy unfiltered",
          "Probes arrive at Caddy while CrowdSec is disabled, so no early drop occurs.",
          "crowdsec",
          [...pre, ...hops("fault", "netbird>caddy", "caddy>crowdsec")],
          { ...off, netbird: "active" },
          {
            crowdsec: "Disabled: bouncer cannot drop probes.",
            caddy: "Forwarding unfiltered probes.",
          },
          { alert: "IPS Bypassed (Exposed)" },
        ),
        st(
          "Authelia absorbs raw login probes",
          "Every probe hits Authelia forward_auth directly, adding brute-force load to auth.",
          "authelia",
          [...pre, ...hops("fault", "netbird>caddy", "caddy>authelia")],
          { ...off, authelia: "faulted" },
          { authelia: "Absorbing login probes that CrowdSec would have dropped." },
          { alert: "Auth Layer Exposed" },
        ),
        st(
          "Workload boundary exposed to probe noise",
          "Authelia still enforces 2FA, but Authelia and Forgejo stay exposed until CrowdSec is re-enabled.",
          "forgejo",
          [...pre, ...hops("fault", "netbird>caddy", "caddy>authelia", "authelia>forgejo")],
          { ...off, authelia: "faulted", forgejo: "faulted" },
          { authelia: "Handling unfiltered retries.", forgejo: "Boundary exposed to probe noise." },
          { alert: "Re-Enable CrowdSec" },
        ),
      ],
    };
  }

  if (id === "container-rollback") {
    const coreNotes = fill(coreIds, `Isolated on ${hostLabel}; unaffected by container fault.`);
    const coreOk: StatusMap = { ...fill(coreIds, "healthy" as NodeVisualStatus), ...csOff };
    return {
      outcomeBadge: "QUADLET ROLLED BACK · CORE UP",
      outcomeTone: "ok",
      verdict:
        "A faulty Forgejo image stays contained inside rootless Podman. Native systemd networking, DNS, Caddy, CrowdSec, and SSH stay up while podman-auto-update rolls back.",
      ingressSummary: "0 Open Ports · SSH Up",
      telemetryNotice: null,
      steps: [
        st(
          "Bad Forgejo update fails health check",
          "An automated image update faults rootless Forgejo inside Podman and crashes on startup.",
          "forgejo",
          hops("fault", "caddy>forgejo"),
          { ...coreOk, forgejo: "faulted", caddy: "active" },
          {
            ...coreNotes,
            forgejo: "New image failed readiness check.",
            caddy: "502 for Forgejo only.",
          },
          { alert: "Quadlet Health Failed" },
        ),
        st(
          "Host core stays isolated and reachable",
          `NetBird, AdGuard Home, Caddy, CrowdSec, and SSH stay live on ${hostLabel} while crash logs route to journald.`,
          "netbird",
          hops("active", "forgejo>journald", "router-nat>netbird"),
          { ...coreOk, netbird: "active", journald: "active", forgejo: "faulted" },
          {
            ...coreNotes,
            netbird: "WireGuard and SSH stay reachable.",
            journald: t.journaldCapped
              ? "Crash logged inside 200M cap."
              : "Crash logged (uncapped).",
          },
          { alert: "Core Intact · Logged" },
        ),
        st(
          "podman-auto-update rolls image back",
          "systemd triggers automatic rollback to the previous verified image digest with no host reboot.",
          "forgejo",
          hops("recovery", "journald>forgejo"),
          { ...coreOk, forgejo: "recovering" },
          { ...coreNotes, forgejo: "Rolling back rootless Quadlet to previous digest." },
          { alert: "Rollback In Progress" },
        ),
        st(
          "Forgejo restored behind Caddy & Authelia",
          "The rolled-back Forgejo container passes health checks and resumes private Git traffic.",
          "forgejo",
          hops("recovery", "caddy>authelia", "authelia>forgejo"),
          { ...coreOk, caddy: "active", authelia: "active", forgejo: "healthy" },
          { ...coreNotes, forgejo: "Healthy on rolled-back image; zero host downtime." },
          { alert: "Recovered · Core Up" },
        ),
      ],
    };
  }

  if (id === "log-flood") {
    const notice =
      "Deterministic model: PCIe AER / ASPM root cause and live EliteBook SSD metrics remain TBD post-install.";
    if (t.journaldCapped) {
      return {
        outcomeBadge: "CLAMPED AT 200 MB · HOST LIVE",
        outcomeTone: "ok",
        verdict:
          "With SystemMaxUse=200M, a modeled PCIe AER log flood rotates cleanly at 200 MB (0.04% of the 512 GB SSD) so SSH, NetBird, and workloads stay live.",
        ingressSummary: "0 Open Ports · SSH Live",
        telemetryNotice: notice,
        steps: [
          st(
            "Modeled PCIe AER error storm begins",
            "Repeated kernel error messages surge into journald (modeled from the unconfirmed ASPM hypothesis).",
            "journald",
            hops("active", "journald>beszel"),
            { journald: "active", beszel: "active" },
            { journald: "High-rate kernel flood entering journald." },
            { ssdPct: 12, ssdLabel: "145 MB / 200 MB Cap", alert: "Log Spike Detected" },
          ),
          st(
            "journald enforces 200M ceiling",
            "SystemMaxUse=200M rotates oldest segments, clamping total log footprint at 200 MB.",
            "journald",
            hops("recovery", "journald>restic"),
            { journald: "recovering", restic: "healthy" },
            { journald: "Clamped at 200 MB (0.04% of 512 GB SSD)." },
            { ssdPct: 16, ssdLabel: "200 MB / 512 GB Cap", alert: "200M Ceiling Holding" },
          ),
          st(
            "Host stays live for dmesg triage",
            "Because the SSD never fills, NetBird and SSH stay live to test pcie_aspm=off vs. pci=noaer.",
            "netbird",
            hops("recovery", "remote-client>router-nat", "router-nat>netbird", "netbird>journald"),
            { ...allHost("healthy"), ...csOff, netbird: "active", journald: "recovering" },
            { journald: "Clamped safely at 200 MB.", netbird: "SSH live for kernel triage." },
            { ssdPct: 16, ssdLabel: "200 MB / 512 GB Cap", alert: "Host Live · Triage OK" },
          ),
        ],
      };
    }
    const [fSt, fNotes] = hostDown(
      "frozen",
      "Frozen after modeled 100% SSD exhaustion; hard reboot required.",
      "Frozen with host filesystem at 100% fill.",
      ["alerting", "External Pi 5 detects missed probes and fires an ntfy alert."],
    );
    return {
      outcomeBadge: "100% SSD FILL · HOST FREEZE",
      outcomeTone: "danger",
      verdict:
        "With journald uncapped, the modeled log flood fills the 512 GB LUKS SSD to 100%, freezing host services and containers until a hard reboot.",
      ingressSummary: "Unreachable (Frozen)",
      telemetryNotice: notice,
      steps: [
        st(
          "Modeled log flood grows unchecked",
          "Without a 200M cap, runaway kernel error writes expand across the 512 GB root filesystem.",
          "journald",
          hops("fault", "journald>restic"),
          { journald: "faulted", beszel: "active" },
          { journald: "No cap configured; simulated journal climbing fast." },
          {
            ssdPct: 68,
            ssdLabel: "348 / 512 GB (Model)",
            host: "Degraded (High I/O)",
            alert: "Disk Pressure Rising",
          },
        ),
        st(
          "Shared 512 GB LUKS SSD hits 100%",
          "Simulated disk hits 100%. SQLite, Podman Quadlets, and systemd state files fail writes.",
          "journald",
          hops("fault", "journald>caddy", "journald>authelia"),
          {
            ...fill(workIds, "faulted" as NodeVisualStatus),
            journald: "frozen",
            caddy: "faulted",
            restic: "faulted",
          },
          { journald: "Modeled 512 GB SSD at 100%; writes failing.", authelia: "SQLite blocked." },
          {
            ssdPct: 100,
            ssdLabel: "512 / 512 GB (100%)",
            host: "Failing (ENOSPC)",
            alert: "Write Failures",
          },
        ),
        st(
          "Host freeze requires hard reboot",
          "Both systemd core and Podman workloads lock up; recovery requires a hard reboot that stalls at LUKS.",
          "journald",
          t.pi5Enabled
            ? hops("alert", "pi5-monitor>netbird", "pi5-monitor>ntfy")
            : hops("fault", "remote-client>router-nat"),
          fSt,
          fNotes,
          {
            ssdPct: 100,
            ssdLabel: "512 GB (100% Freeze)",
            host: "Frozen (Hard Reboot)",
            alert: t.pi5Enabled ? "Pi 5 -> ntfy Sent" : "Silent (Host Frozen)",
          },
        ),
      ],
    };
  }

  // Scenario 5: power-luks
  const localPhrase =
    (
      [
        ["beszel", "Beszel"],
        ["uptime-kuma", "Uptime Kuma"],
        ["ntfy", "ntfy"],
      ] as const
    )
      .filter(([sid]) => config.services.some((s) => s.id === sid))
      .map(([, name]) => name)
      .join(", ") || "host-local monitors";
  const [offSt, offNotes] = hostDown(
    "offline",
    "Powered down after prolonged outage exceeded battery hold.",
    "Containers stopped cleanly during battery shutdown.",
    ["active", "External Pi 5 notes missed heartbeat from EliteBook."],
  );
  const [lockSt, lockNotes] = hostDown(
    "locked",
    "Locked at pre-boot LUKS prompt; systemd has not started.",
    "Locked at pre-boot LUKS prompt; Podman cannot boot.",
    ["active", "Consecutive WireGuard health probes timed out."],
  );
  const [endSt, endNotes] = hostDown(
    "locked",
    "Waiting at LUKS passphrase prompt (needs local/KVM unlock).",
    t.pi5Enabled
      ? "Stopped at LUKS; external Pi 5 notified operator."
      : "Offline with host; single-node monitors stay silent.",
    ["alerting", "External probes detected missed heartbeats and fired an ntfy alert."],
  );

  return {
    outcomeBadge: t.pi5Enabled ? "LUKS STALL · PI 5 NTFY ALERT" : "LUKS STALL · ALERTS SILENT",
    outcomeTone: t.pi5Enabled ? "warn" : "danger",
    verdict: t.pi5Enabled
      ? "The 80%-capped battery rides out short cuts, then a long outage stalls at LUKS. Planned Pi 5 detects the stall and fires an external ntfy alert."
      : `The 80%-capped battery rides out short cuts, then a long outage stalls at LUKS. Because ${localPhrase} died on the same laptop, alerts go silent.`,
    ingressSummary: "Stalled at LUKS",
    telemetryNotice:
      "Modeled outage sequence: EliteBook battery hold time under load remains TBD post-install.",
    steps: [
      st(
        "AC cut; 80%-capped battery engages",
        "Mains drops; the internal battery (80% BIOS cap) absorbs short outages with zero service drop.",
        "netbird",
        hops("active", "router-nat>netbird", "caddy>forgejo"),
        { ...allHost("healthy"), ...csOff, netbird: "active" },
        { netbird: "Short outage absorbed by internal 80%-capped battery." },
        { host: `${hostOk} · Battery`, alert: "Battery Ride-Through" },
      ),
      st(
        "Long outage drains battery",
        "Extended power loss empties the battery; host shuts down cleanly before AC returns.",
        "journald",
        hops("fault", "remote-client>router-nat"),
        offSt,
        offNotes,
        { host: "Powered Down", alert: t.pi5Enabled ? "Pi 5 Checking Host" : "Host Going Dark" },
      ),
      st(
        "Reboot halts at LUKS prompt",
        "AC returns, but Debian 13.8 halts at pre-boot LUKS unlock; systemd and Podman cannot start yet.",
        "caddy",
        hops("fault", "remote-client>router-nat"),
        lockSt,
        lockNotes,
        {
          host: "Locked (LUKS)",
          alert: t.pi5Enabled ? "Heartbeat Timeout" : "Local Monitors Down",
        },
      ),
      st(
        t.pi5Enabled
          ? "Planned Pi 5 fires external ntfy alert"
          : "Single-node blind spot: alerts silent",
        t.pi5Enabled
          ? "Independent Pi 5 (16 GB) detects the stalled EliteBook over WireGuard and fires an external ntfy alert."
          : `Because ${localPhrase} run on the same EliteBook, monitoring died with the host and no alert fires.`,
        t.pi5Enabled ? "pi5-monitor" : "ntfy",
        t.pi5Enabled
          ? hops("alert", "pi5-monitor>netbird", "pi5-monitor>ntfy")
          : hops("fault", "remote-client>router-nat"),
        endSt,
        endNotes,
        {
          host: "Locked (LUKS)",
          alert: t.pi5Enabled ? "Pi 5 -> ntfy Sent" : "Silent (Blind Spot)",
        },
      ),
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
  const scenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0];
  if (!scenario) throw new Error("SCENARIOS must contain at least one scenario.");

  const presentIds = new Set<TopologyNodeId>([
    ...config.boundaryNodes.map((b) => b.id),
    ...config.services.map((s) => s.id),
  ]);
  const availableServiceIds = config.services.map((s) => s.id);
  const fallbackNode: TopologyNodeId =
    availableServiceIds[0] ?? config.boundaryNodes[0]?.id ?? "remote-client";

  const built = buildScenarioSpec(scenario.id, toggles, config);
  const base = buildBaseStatuses(config, toggles);
  const coreCount = config.services.filter((s) => s.layer === "host-core").length;
  const defSsdPct = toggles.journaldCapped ? 4 : 8;
  const defSsdLabel = toggles.journaldCapped ? "< 200 MB (200M Cap)" : "Uncapped (No Cap)";
  const defHost = `Healthy (${coreCount}/${coreCount})`;
  const defAlert = toggles.pi5Enabled ? "Host + Pi 5 Active" : "Host Monitoring";

  const steps: ScenarioStep[] = built.steps.map((raw, index) => {
    const nodeStatuses: Record<string, NodeVisualStatus> = { ...base.statuses };
    const nodeNotes: Record<string, string> = { ...base.notes };
    for (const [k, v] of Object.entries(raw.statuses))
      if (v && presentIds.has(k as TopologyNodeId)) nodeStatuses[k] = v;
    for (const [k, v] of Object.entries(raw.notes))
      if (v && presentIds.has(k as TopologyNodeId)) nodeNotes[k] = v;
    return {
      index,
      title: raw.title,
      summary: raw.summary,
      focusNodeId: presentIds.has(raw.focusNodeId) ? raw.focusNodeId : fallbackNode,
      activeHops: raw.activeHops.filter((e) => presentIds.has(e.from) && presentIds.has(e.to)),
      nodeStatuses,
      nodeNotes,
      ssdFillPct: raw.ssdPct ?? defSsdPct,
      ssdUsedLabel: raw.ssdLabel ?? defSsdLabel,
      hostCoreSummary: raw.host ?? defHost,
      alertSummary: raw.alert ?? defAlert,
    };
  });

  const last = Math.max(0, steps.length - 1);
  const idx = stepIndex === undefined ? last : Math.max(0, Math.min(last, Math.trunc(stepIndex)));
  const currentStep = steps[idx] ?? steps[0];
  if (!currentStep) throw new Error(`Scenario "${scenario.id}" produced zero steps.`);

  return {
    scenarioId: scenario.id,
    scenario,
    toggles: { ...toggles },
    stepIndex: idx,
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
    selectedNodeId:
      selectedNodeId && presentIds.has(selectedNodeId) ? selectedNodeId : currentStep.focusNodeId,
    availableServiceIds,
  };
}

export function createDebianServerSim(
  config: TopologyConfig = DEFAULT_TOPOLOGY,
  initialScenario: ScenarioId = "zero-port-request",
  initialToggles: Partial<SimulationToggles> = {},
) {
  let scenarioId: ScenarioId = initialScenario;
  let toggles: SimulationToggles = { ...DEFAULT_TOGGLES, ...initialToggles };
  let stepIndex: number | undefined;
  let selectedNodeId: TopologyNodeId | undefined;

  const compute = (): SimulationSnapshot => {
    const snap = evaluateScenario(scenarioId, toggles, config, stepIndex, selectedNodeId);
    stepIndex = snap.stepIndex;
    selectedNodeId = snap.selectedNodeId;
    return snap;
  };
  const reset = (nextStep?: number) => {
    stepIndex = nextStep;
    selectedNodeId = undefined;
    return compute();
  };

  return {
    getSnapshot: () => compute(),
    selectScenario: (nextId: ScenarioId, startAtFirstStep = false) => {
      scenarioId = nextId;
      return reset(startAtFirstStep ? 0 : undefined);
    },
    setToggle: (key: keyof SimulationToggles, value: boolean) => {
      toggles = { ...toggles, [key]: value };
      return reset();
    },
    toggleOption: (key: keyof SimulationToggles) => {
      toggles = { ...toggles, [key]: !toggles[key] };
      return reset();
    },
    setStep: (nextStep: number) => reset(nextStep),
    nextStep: () => reset((compute().stepIndex + 1) % compute().stepCount),
    prevStep: () => {
      const c = compute();
      return reset(c.stepIndex > 0 ? c.stepIndex - 1 : c.stepCount - 1);
    },
    selectNode: (nodeId: TopologyNodeId) => {
      selectedNodeId = nodeId;
      return compute();
    },
  };
}

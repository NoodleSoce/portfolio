type TopologyLayerId = "host-core" | "workloads" | "external";

type HostPlatformKind = "debian-systemd" | "proxmox-ve";

export interface TopologyLayer {
  readonly id: TopologyLayerId;
  readonly label: string;
  readonly shortLabel: string;
  readonly platform?: HostPlatformKind;
  readonly workloadRuntime?: string;
  readonly optional?: boolean;
  readonly description: string;
}

export type ServiceId =
  | "netbird"
  | "tailscale"
  | "adguard"
  | "caddy"
  | "crowdsec"
  | "journald"
  | "restic"
  | "authelia"
  | "forgejo"
  | "beszel"
  | "uptime-kuma"
  | "ntfy"
  | "pi5-monitor";

type BoundaryNodeId = "remote-client" | "router-nat";

export type TopologyNodeId = ServiceId | BoundaryNodeId;

interface ServiceDefinition {
  readonly id: ServiceId;
  readonly label: string;
  readonly shortRole: string;
  readonly layer: TopologyLayerId;
  readonly removable?: boolean;
  readonly unitHint: string;
  readonly details: string;
  readonly failureImpact: string;
}

interface BoundaryNodeDefinition {
  readonly id: BoundaryNodeId;
  readonly label: string;
  readonly shortRole: string;
  readonly layerLabel: string;
  readonly unitHint: string;
  readonly details: string;
  readonly failureImpact: string;
}

type TopologyEdgeKind = "mesh" | "proxy" | "security" | "ops" | "external";

interface TopologyEdge {
  readonly id: string;
  readonly from: TopologyNodeId;
  readonly to: TopologyNodeId;
  readonly kind: TopologyEdgeKind;
  readonly label?: string;
}

export interface TopologyConfig {
  readonly hostTitle: string;
  readonly hardwareSpec: string;
  readonly layers: readonly TopologyLayer[];
  readonly services: readonly ServiceDefinition[];
  readonly boundaryNodes: readonly BoundaryNodeDefinition[];
  readonly edges: readonly TopologyEdge[];
}

/**
 * Declarative architectural layers.
 * To migrate the host later, change `host-core` to `platform: "proxmox-ve"` with updated labels
 * and adjust `workloads` runtime text without touching SVG coordinates or scenario wiring.
 */
export const TOPOLOGY_LAYERS: readonly TopologyLayer[] = [
  {
    id: "host-core",
    label: "Debian 13.8 · Native systemd",
    shortLabel: "HOST CORE",
    platform: "debian-systemd",
    description:
      "Core networking, reverse proxy, intrusion prevention, log caps, and backups run directly under native systemd so container faults cannot cut off remote access.",
  },
  {
    id: "workloads",
    label: "Rootless Podman Quadlets",
    shortLabel: "WORKLOADS",
    workloadRuntime: "podman-quadlets",
    description:
      "Unprivileged application containers managed by systemd Quadlets with automatic rollback via podman-auto-update and inherited host journald limits.",
  },
  {
    id: "external",
    label: "Planned Pi 5 (16 GB) Monitor",
    shortLabel: "EXTERNAL NODE",
    optional: true,
    description:
      "Planned separate Raspberry Pi 5 node on the same WireGuard mesh so Prometheus, Grafana, Loki, and ntfy alerts survive EliteBook hangs or LUKS boot stalls.",
  },
];

/**
 * Declarative service catalog.
 * Removing an optional entry (such as `uptime-kuma`) or reordering services automatically recalculates
 * the SVG grid layout, structural edges, and scenario state outputs.
 */
export const SERVICES: readonly ServiceDefinition[] = [
  {
    id: "netbird",
    label: "NetBird",
    shortRole: "Primary WireGuard",
    layer: "host-core",
    unitHint: "systemd · netbird.service",
    details:
      "Primary open-source WireGuard mesh client linking remote devices to the HP EliteBook with zero open router ports.",
    failureImpact:
      "If NetBird stops, Tailscale remains configured natively on the host as an alternate WireGuard path.",
  },
  {
    id: "tailscale",
    label: "Tailscale",
    shortRole: "Backup mesh",
    layer: "host-core",
    removable: true,
    unitHint: "systemd · tailscaled.service",
    details:
      "Secondary WireGuard mesh fallback retained for restrictive outside networks where NetBird relay traversal fails.",
    failureImpact:
      "Optional redundancy layer; primary access continues through NetBird if omitted.",
  },
  {
    id: "adguard",
    label: "AdGuard Home",
    shortRole: "Split DNS",
    layer: "host-core",
    unitHint: "systemd · AdGuardHome.service",
    details:
      "Resolves private .home.arpa service records inside the WireGuard mesh while filtering upstream DNS ads and trackers.",
    failureImpact:
      "Running natively on systemd prevents container restarts from breaking private name resolution.",
  },
  {
    id: "caddy",
    label: "Caddy",
    shortRole: "HTTPS proxy",
    layer: "host-core",
    unitHint: "systemd · caddy.service",
    details:
      "Terminates internal TLS for .home.arpa routes, enforces CrowdSec bouncer checks, and delegates login verification to Authelia forward_auth.",
    failureImpact:
      "Isolating Caddy on the host keeps TLS termination and intrusion filtering outside the container runtime.",
  },
  {
    id: "journald",
    label: "journald",
    shortRole: "200M log cap",
    layer: "host-core",
    unitHint: "systemd · SystemMaxUse=200M",
    details:
      "Collects kernel, systemd, and rootless Podman logs under a strict 200 MB ceiling on the single 512 GB LUKS SSD.",
    failureImpact:
      "Without a hard ceiling, runaway kernel or PCIe AER error floods can fill the single SSD and freeze the host.",
  },
  {
    id: "crowdsec",
    label: "CrowdSec",
    shortRole: "Caddy bouncer",
    layer: "host-core",
    removable: true,
    unitHint: "systemd · crowdsec + bouncer",
    details:
      "Host-side intrusion prevention engine paired with the Caddy bouncer to drop repeated probes and brute-force sources before auth or app layers.",
    failureImpact:
      "Disabling CrowdSec lets abusive probe bursts reach Authelia and upstream Quadlet workloads directly.",
  },
  {
    id: "restic",
    label: "restic",
    shortRole: "Off-box backups",
    layer: "host-core",
    unitHint: "systemd timer · encrypted snapshots",
    details:
      "Encrypted, deduplicated backup snapshots targeting off-box storage for configs, Forgejo repos, and SQLite state. Timed restore duration remains TBD.",
    failureImpact:
      "Independent host timer keeps backup scheduling outside application container updates.",
  },
  {
    id: "authelia",
    label: "Authelia",
    shortRole: "SSO / 2FA gate",
    layer: "workloads",
    unitHint: "Quadlet · rootless Podman (SQLite)",
    details:
      "Provides forward_auth single sign-on and 2FA behind Caddy before protected internal services accept traffic.",
    failureImpact:
      "If Authelia is unreachable, Caddy fails closed and blocks unauthenticated access to gated apps.",
  },
  {
    id: "forgejo",
    label: "Forgejo",
    shortRole: "Private Git",
    layer: "workloads",
    unitHint: "Quadlet · rootless Podman",
    details:
      "Lightweight self-hosted Git mirror for repositories and server configuration files behind Caddy and Authelia.",
    failureImpact:
      "A broken container update rolls back via podman-auto-update without touching host networking or SSH.",
  },
  {
    id: "beszel",
    label: "Beszel",
    shortRole: "Host metrics",
    layer: "workloads",
    removable: true,
    unitHint: "Quadlet hub + native Beszel Agent",
    details:
      "Low-overhead CPU, RAM, disk, and temperature dashboard fed by the native Beszel Agent without heavy write amplification on the laptop SSD.",
    failureImpact:
      "Hosted on the EliteBook itself, so it goes dark during a full host freeze or LUKS boot stall.",
  },
  {
    id: "uptime-kuma",
    label: "Uptime Kuma",
    shortRole: "Status probes",
    layer: "workloads",
    removable: true,
    unitHint: "Quadlet · rootless Podman",
    details:
      "Periodic service availability checks inside the Podman layer. Marked removable in topology config for lean future revisions.",
    failureImpact:
      "Local probes cannot fire alerts if the host OS freezes or stops at the pre-boot LUKS prompt.",
  },
  {
    id: "ntfy",
    label: "ntfy",
    shortRole: "Push alerts",
    layer: "workloads",
    removable: true,
    unitHint: "Quadlet · rootless Podman",
    details:
      "Push notification broker for service alerts. Local instances go silent if the EliteBook stalls; an external Pi 5 path keeps alerts reachable.",
    failureImpact:
      "Single-node deployments lose local push delivery whenever the host loses power or freezes.",
  },
  {
    id: "pi5-monitor",
    label: "Pi 5 Monitor",
    shortRole: "Prom · Grafana · Loki",
    layer: "external",
    removable: true,
    unitHint: "Planned external node · 16 GB RAM",
    details:
      "Planned Raspberry Pi 5 (16 GB) node polling the EliteBook over WireGuard and firing external ntfy alerts when the primary laptop goes unreachable.",
    failureImpact:
      "Not deployed yet; enabling it in this model contrasts single-node silence against decoupled external alerting.",
  },
];

const BOUNDARY_NODES: readonly BoundaryNodeDefinition[] = [
  {
    id: "remote-client",
    label: "Remote Client",
    shortRole: "Public Wi-Fi / LTE",
    layerLabel: "OUTSIDE NETWORK",
    unitHint: "Laptop or phone · WireGuard peer",
    details:
      "Authorized laptop or phone connecting from untrusted public Wi-Fi or mobile data over an encrypted WireGuard mesh.",
    failureImpact: "All remote admin and web traffic originates here with no direct LAN exposure.",
  },
  {
    id: "router-nat",
    label: "Router / NAT",
    shortRole: "0 open ports",
    layerLabel: "HOME ROUTER BOUNDARY",
    unitHint: "NAT traversal · zero port forwarding",
    details:
      "Home router firewall boundary with zero inbound ports forwarded. Outbound mesh hole-punching keeps the home IP closed to unsolicited scans.",
    failureImpact:
      "Eliminates direct internet exposure of SSH, DNS, and web admin ports at the router edge.",
  },
];

const DEFAULT_EDGES: readonly TopologyEdge[] = [
  { id: "e-client-nat", from: "remote-client", to: "router-nat", kind: "mesh" },
  { id: "e-nat-netbird", from: "router-nat", to: "netbird", kind: "mesh" },
  { id: "e-nat-tailscale", from: "router-nat", to: "tailscale", kind: "mesh" },
  { id: "e-netbird-adguard", from: "netbird", to: "adguard", kind: "mesh" },
  { id: "e-adguard-caddy", from: "adguard", to: "caddy", kind: "proxy" },
  { id: "e-caddy-crowdsec", from: "caddy", to: "crowdsec", kind: "security" },
  {
    id: "e-caddy-authelia",
    from: "caddy",
    to: "authelia",
    kind: "security",
    label: "forward_auth",
  },
  { id: "e-authelia-forgejo", from: "authelia", to: "forgejo", kind: "proxy" },
  { id: "e-caddy-forgejo", from: "caddy", to: "forgejo", kind: "proxy" },
  { id: "e-journald-restic", from: "journald", to: "restic", kind: "ops" },
  { id: "e-beszel-kuma", from: "beszel", to: "uptime-kuma", kind: "ops" },
  { id: "e-kuma-ntfy", from: "uptime-kuma", to: "ntfy", kind: "ops" },
  { id: "e-beszel-ntfy", from: "beszel", to: "ntfy", kind: "ops" },
  { id: "e-pi5-netbird", from: "pi5-monitor", to: "netbird", kind: "external" },
  { id: "e-pi5-ntfy", from: "pi5-monitor", to: "ntfy", kind: "external" },
];

export const DEFAULT_TOPOLOGY: TopologyConfig = {
  hostTitle: "HP ELITEBOOK · DEBIAN 13.8 HEADLESS",
  hardwareSpec: "i5-8265U · 16 GB DDR4 · 512 GB LUKS SSD · 80% BIOS CAP",
  layers: TOPOLOGY_LAYERS,
  services: SERVICES,
  boundaryNodes: BOUNDARY_NODES,
  edges: DEFAULT_EDGES,
};

interface RectBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface LayoutLayerFrame extends RectBox {
  readonly id: TopologyLayerId;
  readonly label: string;
  readonly shortLabel: string;
  readonly optional: boolean;
  readonly platform?: HostPlatformKind;
}

interface LayoutNode extends RectBox {
  readonly id: TopologyNodeId;
  readonly label: string;
  readonly shortRole: string;
  readonly layer: TopologyLayerId | "outside";
  readonly layerLabel: string;
  readonly unitHint: string;
  readonly details: string;
  readonly failureImpact: string;
  readonly cx: number;
  readonly cy: number;
  readonly isService: boolean;
  readonly removable: boolean;
}

interface LayoutEdge {
  readonly id: string;
  readonly from: TopologyNodeId;
  readonly to: TopologyNodeId;
  readonly kind: TopologyEdgeKind;
  readonly d: string;
  readonly label?: string;
}

interface TopologyLayout {
  readonly width: number;
  readonly height: number;
  readonly natBoundaryX: number;
  readonly hostFrame: RectBox;
  readonly layers: readonly LayoutLayerFrame[];
  readonly nodes: readonly LayoutNode[];
  readonly nodeById: ReadonlyMap<TopologyNodeId, LayoutNode>;
  readonly edges: readonly LayoutEdge[];
}

export function buildOrthogonalPath(from: LayoutNode, to: LayoutNode): string {
  const dx = to.cx - from.cx;
  const dy = to.cy - from.cy;

  // Mostly horizontal neighbor or cross-column flow
  if (Math.abs(dx) >= Math.abs(dy)) {
    const startX = dx >= 0 ? from.x + from.width : from.x;
    const endX = dx >= 0 ? to.x : to.x + to.width;
    const startY = from.cy;
    const endY = to.cy;

    if (Math.abs(startY - endY) <= 4) {
      return `M ${startX} ${startY} L ${endX} ${endY}`;
    }
    const midX = Math.round((startX + endX) / 2);
    return `M ${startX} ${startY} H ${midX} V ${endY} H ${endX}`;
  }

  // Mostly vertical flow within a column or between host and external node
  const startY = dy >= 0 ? from.y + from.height : from.y;
  const endY = dy >= 0 ? to.y : to.y + to.height;
  const startX = from.cx;
  const endX = to.cx;

  if (Math.abs(startX - endX) <= 4) {
    return `M ${startX} ${startY} L ${endX} ${endY}`;
  }
  const midY = Math.round((startY + endY) / 2);
  return `M ${startX} ${startY} V ${midY} H ${endX} V ${endY}`;
}

export function computeTopologyLayout(config: TopologyConfig = DEFAULT_TOPOLOGY): TopologyLayout {
  const SVG_WIDTH = 960;
  const NAT_X = 204;

  const hostCoreServices = config.services.filter((svc) => svc.layer === "host-core");
  const workloadServices = config.services.filter((svc) => svc.layer === "workloads");
  const externalServices = config.services.filter((svc) => svc.layer === "external");

  const CARD_H = 62;
  const ROW_GAP = 12;
  const LAYER_HEADER_H = 34;
  const LAYER_PAD_BOTTOM = 16;

  const hostRows = Math.max(1, Math.ceil(hostCoreServices.length / 2));
  const workloadRows = Math.max(1, Math.ceil(workloadServices.length / 2));
  const maxInnerRows = Math.max(hostRows, workloadRows, 3);

  const innerContentH = maxInnerRows * CARD_H + Math.max(0, maxInnerRows - 1) * ROW_GAP;
  const layerBoxH = LAYER_HEADER_H + innerContentH + LAYER_PAD_BOTTOM;
  const hostTop = 28;
  const layerTop = hostTop + 30;
  const hostHeight = 30 + layerBoxH + 14;

  const hostFrame: RectBox = {
    x: 270,
    y: hostTop,
    width: 674,
    height: hostHeight,
  };

  const layerById = new Map(config.layers.map((layer) => [layer.id, layer]));
  const hostCoreLayer = layerById.get("host-core");
  const workloadsLayer = layerById.get("workloads");
  const externalLayer = layerById.get("external");

  const hostCoreFrame: LayoutLayerFrame = {
    id: "host-core",
    label: hostCoreLayer?.label ?? "Host Core",
    shortLabel: hostCoreLayer?.shortLabel ?? "HOST CORE",
    optional: Boolean(hostCoreLayer?.optional),
    ...(hostCoreLayer?.platform ? { platform: hostCoreLayer.platform } : {}),
    x: 284,
    y: layerTop,
    width: 318,
    height: layerBoxH,
  };

  const workloadsFrame: LayoutLayerFrame = {
    id: "workloads",
    label: workloadsLayer?.label ?? "Workloads",
    shortLabel: workloadsLayer?.shortLabel ?? "WORKLOADS",
    optional: Boolean(workloadsLayer?.optional),
    x: 622,
    y: layerTop,
    width: 308,
    height: layerBoxH,
  };

  const externalTop = hostFrame.y + hostFrame.height + 20;
  const externalHeight = 96;
  const externalFrame: LayoutLayerFrame = {
    id: "external",
    label: externalLayer?.label ?? "External Node",
    shortLabel: externalLayer?.shortLabel ?? "EXTERNAL NODE",
    optional: externalLayer?.optional ?? true,
    x: 16,
    y: externalTop,
    width: 928,
    height: externalHeight,
  };

  const layers: LayoutLayerFrame[] = [hostCoreFrame, workloadsFrame];
  if (externalLayer || externalServices.length > 0) {
    layers.push(externalFrame);
  }

  const nodes: LayoutNode[] = [];

  // Boundary nodes aligned with Row 0 of host-core so initial mesh hops travel straight across NAT
  const row0Y = layerTop + LAYER_HEADER_H;
  for (const boundary of config.boundaryNodes) {
    const isClient = boundary.id === "remote-client";
    const x = isClient ? 18 : 152;
    const width = isClient ? 120 : 104;
    const y = row0Y;
    const height = CARD_H;
    nodes.push({
      id: boundary.id,
      label: boundary.label,
      shortRole: boundary.shortRole,
      layer: "outside",
      layerLabel: boundary.layerLabel,
      unitHint: boundary.unitHint,
      details: boundary.details,
      failureImpact: boundary.failureImpact,
      x,
      y,
      width,
      height,
      cx: x + width / 2,
      cy: y + height / 2,
      isService: false,
      removable: false,
    });
  }

  const placeGridServices = (
    items: readonly ServiceDefinition[],
    frame: LayoutLayerFrame,
    cardWidth: number,
  ): void => {
    const padX = 12;
    const colGap = frame.width - padX * 2 - cardWidth * 2;
    items.forEach((svc, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = frame.x + padX + col * (cardWidth + colGap);
      const y = frame.y + LAYER_HEADER_H + row * (CARD_H + ROW_GAP);
      nodes.push({
        id: svc.id,
        label: svc.label,
        shortRole: svc.shortRole,
        layer: svc.layer,
        layerLabel: frame.label,
        unitHint: svc.unitHint,
        details: svc.details,
        failureImpact: svc.failureImpact,
        x,
        y,
        width: cardWidth,
        height: CARD_H,
        cx: x + cardWidth / 2,
        cy: y + CARD_H / 2,
        isService: true,
        removable: Boolean(svc.removable),
      });
    });
  };

  placeGridServices(hostCoreServices, hostCoreFrame, 142);
  placeGridServices(workloadServices, workloadsFrame, 137);

  // External layer nodes flow horizontally inside the bottom strip
  const extCardW = 260;
  const extCardH = 54;
  externalServices.forEach((svc, idx) => {
    const x = externalFrame.x + 16 + idx * (extCardW + 14);
    const y = externalFrame.y + 32;
    nodes.push({
      id: svc.id,
      label: svc.label,
      shortRole: svc.shortRole,
      layer: svc.layer,
      layerLabel: externalFrame.label,
      unitHint: svc.unitHint,
      details: svc.details,
      failureImpact: svc.failureImpact,
      x,
      y,
      width: extCardW,
      height: extCardH,
      cx: x + extCardW / 2,
      cy: y + extCardH / 2,
      isService: true,
      removable: Boolean(svc.removable),
    });
  });

  const nodeById = new Map<TopologyNodeId, LayoutNode>(nodes.map((node) => [node.id, node]));

  const edges: LayoutEdge[] = [];
  for (const edge of config.edges) {
    const fromNode = nodeById.get(edge.from);
    const toNode = nodeById.get(edge.to);
    if (!fromNode || !toNode) continue;
    edges.push({
      id: edge.id,
      from: edge.from,
      to: edge.to,
      kind: edge.kind,
      d: buildOrthogonalPath(fromNode, toNode),
      ...(edge.label ? { label: edge.label } : {}),
    });
  }

  const totalHeight = layers.some((layer) => layer.id === "external")
    ? externalFrame.y + externalFrame.height + 16
    : hostFrame.y + hostFrame.height + 18;

  return {
    width: SVG_WIDTH,
    height: totalHeight,
    natBoundaryX: NAT_X,
    hostFrame,
    layers,
    nodes,
    nodeById,
    edges,
  };
}

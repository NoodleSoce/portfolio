type TopologyLayerId = "host-core" | "workloads" | "external";
type HostPlatformKind = "debian-systemd" | "proxmox-ve";
type TopologyEdgeKind = "mesh" | "proxy" | "security" | "ops" | "external";
type BoundaryNodeId = "remote-client" | "router-nat";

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

export type TopologyNodeId = ServiceId | BoundaryNodeId;

export interface TopologyLayer {
  readonly id: TopologyLayerId;
  readonly label: string;
  readonly shortLabel: string;
  readonly platform?: HostPlatformKind;
  readonly optional?: boolean;
}

interface NodeMeta {
  readonly label: string;
  readonly shortRole: string;
  readonly unitHint: string;
  readonly details: string;
  readonly failureImpact: string;
}

interface ServiceDefinition extends NodeMeta {
  readonly id: ServiceId;
  readonly layer: TopologyLayerId;
  readonly removable?: boolean;
}

interface BoundaryNodeDefinition extends NodeMeta {
  readonly id: BoundaryNodeId;
  readonly layerLabel: string;
}

interface TopologyEdge {
  readonly from: TopologyNodeId;
  readonly to: TopologyNodeId;
  readonly kind: TopologyEdgeKind;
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
 * Swap `host-core` to `platform: "proxmox-ve"` with updated labels here without touching SVG coordinates.
 */
export const TOPOLOGY_LAYERS: readonly TopologyLayer[] = [
  {
    id: "host-core",
    label: "Debian 13.8 · Native systemd",
    shortLabel: "HOST CORE",
    platform: "debian-systemd",
  },
  {
    id: "workloads",
    label: "Rootless Podman Quadlets",
    shortLabel: "WORKLOADS",
  },
  {
    id: "external",
    label: "Planned Pi 5 (16 GB) Monitor",
    shortLabel: "EXTERNAL NODE",
    optional: true,
  },
];

/**
 * Declarative service catalog (3-col host-core, 2-col workloads, bottom external strip).
 * Removing optional services (such as `uptime-kuma`) automatically recalculates layout, edges, and scenarios.
 */
export const SERVICES: readonly ServiceDefinition[] = [
  {
    id: "netbird",
    label: "NetBird",
    shortRole: "WireGuard mesh",
    layer: "host-core",
    unitHint: "systemd · netbird.service",
    details:
      "Primary open-source WireGuard mesh linking remote peers to the EliteBook with zero open router ports.",
    failureImpact: "Tailscale stays configured natively as a backup WireGuard path.",
  },
  {
    id: "adguard",
    label: "AdGuard Home",
    shortRole: "Split DNS",
    layer: "host-core",
    unitHint: "systemd · AdGuardHome.service",
    details:
      "Resolves private .home.arpa records inside the WireGuard mesh while filtering upstream DNS ads.",
    failureImpact: "Running natively prevents container restarts from breaking private DNS.",
  },
  {
    id: "caddy",
    label: "Caddy",
    shortRole: "HTTPS proxy",
    layer: "host-core",
    unitHint: "systemd · caddy.service",
    details:
      "Terminates internal TLS, enforces the CrowdSec bouncer, and delegates logins to Authelia forward_auth.",
    failureImpact: "Host isolation keeps TLS termination and IPS filtering outside Podman.",
  },
  {
    id: "tailscale",
    label: "Tailscale",
    shortRole: "Backup mesh",
    layer: "host-core",
    removable: true,
    unitHint: "systemd · tailscaled.service",
    details:
      "Secondary WireGuard fallback retained for restrictive networks where NetBird relay traversal fails.",
    failureImpact: "Optional redundancy; primary access continues through NetBird if omitted.",
  },
  {
    id: "journald",
    label: "journald",
    shortRole: "200M log cap",
    layer: "host-core",
    unitHint: "systemd · SystemMaxUse=200M",
    details:
      "Collects kernel, systemd, and Podman logs under a hard 200 MB cap on the single 512 GB LUKS SSD.",
    failureImpact: "Without a cap, runaway kernel or PCIe AER error floods can fill the SSD.",
  },
  {
    id: "crowdsec",
    label: "CrowdSec",
    shortRole: "Caddy bouncer",
    layer: "host-core",
    removable: true,
    unitHint: "systemd · crowdsec + bouncer",
    details:
      "Host-side intrusion prevention engine paired with the Caddy bouncer to drop probes before auth or apps.",
    failureImpact: "Disabling it lets abusive probe bursts reach Authelia and Quadlets directly.",
  },
  {
    id: "restic",
    label: "restic",
    shortRole: "Off-box backups",
    layer: "host-core",
    unitHint: "systemd timer · encrypted snapshots",
    details:
      "Encrypted deduplicated snapshots for configs, Forgejo repos, and SQLite. Timed restore duration remains TBD.",
    failureImpact: "Independent host timer keeps backups outside container update failures.",
  },
  {
    id: "authelia",
    label: "Authelia",
    shortRole: "SSO / 2FA gate",
    layer: "workloads",
    unitHint: "Quadlet · rootless Podman (SQLite)",
    details:
      "Enforces forward_auth single sign-on and 2FA behind Caddy before protected apps accept traffic.",
    failureImpact: "If Authelia is down, Caddy fails closed and blocks unauthenticated access.",
  },
  {
    id: "forgejo",
    label: "Forgejo",
    shortRole: "Private Git",
    layer: "workloads",
    unitHint: "Quadlet · rootless Podman",
    details:
      "Lightweight self-hosted Git mirror for repositories and configs behind Caddy and Authelia.",
    failureImpact:
      "Bad updates roll back via podman-auto-update without affecting host networking.",
  },
  {
    id: "beszel",
    label: "Beszel",
    shortRole: "Host metrics",
    layer: "workloads",
    removable: true,
    unitHint: "Quadlet hub + native Beszel Agent",
    details:
      "Low-overhead CPU, RAM, disk, and temperature dashboard fed by the native agent without heavy SSD writes.",
    failureImpact: "Hosted on the EliteBook, so it goes dark during a host freeze or LUKS stall.",
  },
  {
    id: "uptime-kuma",
    label: "Uptime Kuma",
    shortRole: "Status probes",
    layer: "workloads",
    removable: true,
    unitHint: "Quadlet · rootless Podman",
    details:
      "Periodic service availability checks inside Podman. Marked removable in topology config.",
    failureImpact: "Local probes cannot fire alerts if the host freezes or stalls at LUKS.",
  },
  {
    id: "ntfy",
    label: "ntfy",
    shortRole: "Push alerts",
    layer: "workloads",
    removable: true,
    unitHint: "Quadlet · rootless Podman",
    details: "Push notification broker for alerts. Local instances go silent if the laptop stalls.",
    failureImpact: "Single-node deployments lose push delivery whenever the host goes down.",
  },
  {
    id: "pi5-monitor",
    label: "Pi 5 Monitor",
    shortRole: "Prom · Grafana · Loki",
    layer: "external",
    removable: true,
    unitHint: "Planned external node · 16 GB RAM",
    details:
      "Planned Raspberry Pi 5 (16 GB) polling over WireGuard and firing external ntfy outage alerts.",
    failureImpact: "Planned hardware; toggling it compares single-node silence vs external alerts.",
  },
];

const BOUNDARY_NODES: readonly BoundaryNodeDefinition[] = [
  {
    id: "remote-client",
    label: "Remote Client",
    shortRole: "Wi-Fi / LTE peer",
    layerLabel: "OUTSIDE NETWORK",
    unitHint: "Laptop or phone · WireGuard peer",
    details: "Authorized device connecting from untrusted Wi-Fi or LTE over WireGuard.",
    failureImpact: "All remote admin and web traffic originates here with zero LAN exposure.",
  },
  {
    id: "router-nat",
    label: "Router / NAT",
    shortRole: "0 open ports",
    layerLabel: "HOME ROUTER BOUNDARY",
    unitHint: "NAT traversal · zero port forwarding",
    details:
      "Home router firewall with zero inbound ports forwarded; outbound mesh hole-punching keeps the IP closed.",
    failureImpact: "Eliminates direct internet exposure of SSH, DNS, and web admin ports.",
  },
];

const DEFAULT_EDGES: readonly TopologyEdge[] = [
  { from: "remote-client", to: "router-nat", kind: "mesh" },
  { from: "router-nat", to: "netbird", kind: "mesh" },
  { from: "router-nat", to: "tailscale", kind: "mesh" },
  { from: "netbird", to: "adguard", kind: "mesh" },
  { from: "adguard", to: "caddy", kind: "proxy" },
  { from: "caddy", to: "crowdsec", kind: "security" },
  { from: "caddy", to: "authelia", kind: "security" },
  { from: "authelia", to: "forgejo", kind: "proxy" },
  { from: "journald", to: "restic", kind: "ops" },
  { from: "beszel", to: "uptime-kuma", kind: "ops" },
  { from: "uptime-kuma", to: "ntfy", kind: "ops" },
  { from: "beszel", to: "ntfy", kind: "ops" },
  { from: "pi5-monitor", to: "netbird", kind: "external" },
  { from: "pi5-monitor", to: "ntfy", kind: "external" },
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

interface LayoutLayerFrame extends RectBox, TopologyLayer {}

export interface LayoutNode extends RectBox, NodeMeta {
  readonly id: TopologyNodeId;
  readonly layer: TopologyLayerId | "outside";
  readonly layerLabel: string;
  readonly cx: number;
  readonly cy: number;
  readonly removable: boolean;
}

export interface TopologyLayout {
  readonly width: number;
  readonly height: number;
  readonly natBoundaryX: number;
  readonly hostFrame: RectBox;
  readonly layers: readonly LayoutLayerFrame[];
  readonly nodes: readonly LayoutNode[];
  readonly nodeById: ReadonlyMap<TopologyNodeId, LayoutNode>;
  readonly edges: readonly (TopologyEdge & { readonly d: string })[];
}

export function buildOrthogonalPath(
  from: LayoutNode,
  to: LayoutNode,
  allNodes?: readonly LayoutNode[],
): string {
  // Route external Pi 5 links along the dedicated corridor between host and external frames
  if (from.layer === "external" || to.layer === "external") {
    const ext = from.layer === "external" ? from : to;
    const host = from.layer === "external" ? to : from;
    const busY = ext.y - 9;
    const sY = from.layer === "external" ? from.y : from.y + from.height;
    const eY = to.layer === "external" ? to.y : to.y + to.height;
    if (host.id === "netbird") {
      return from.layer === "external"
        ? `M ${from.cx} ${sY} V ${busY} H 144 V ${host.cy} H ${host.x}`
        : `M ${host.x} ${host.cy} H 144 V ${busY} H ${to.cx} V ${eY}`;
    }
    return `M ${from.cx} ${sY} V ${busY} H ${to.cx} V ${eY}`;
  }

  const dx = to.cx - from.cx;
  const dy = to.cy - from.cy;
  if (Math.abs(dx) >= Math.abs(dy)) {
    const sX = dx >= 0 ? from.x + from.width : from.x;
    const eX = dx >= 0 ? to.x : to.x + to.width;
    if (Math.abs(from.cy - to.cy) <= 4) {
      const lo = Math.min(sX, eX);
      const hi = Math.max(sX, eX);
      const blocked = allNodes?.some(
        (n) =>
          n.id !== from.id &&
          n.id !== to.id &&
          n.x < hi - 2 &&
          n.x + n.width > lo + 2 &&
          from.cy >= n.y - 2 &&
          from.cy <= n.y + n.height + 2,
      );
      if (blocked) {
        // Route cleanly through the horizontal row gutter underneath so layer headers stay unobstructed
        const fromBottom = from.y + from.height;
        const toBottom = to.y + to.height;
        const laneY = Math.max(fromBottom, toBottom) + 9;
        return `M ${from.cx} ${fromBottom} V ${laneY} H ${to.cx} V ${toBottom}`;
      }
      return `M ${sX} ${from.cy} L ${eX} ${to.cy}`;
    }
    return `M ${sX} ${from.cy} H ${Math.round((sX + eX) / 2)} V ${to.cy} H ${eX}`;
  }

  const sY = dy >= 0 ? from.y + from.height : from.y;
  const eY = dy >= 0 ? to.y : to.y + to.height;
  if (Math.abs(from.cx - to.cx) <= 4) return `M ${from.cx} ${sY} L ${to.cx} ${eY}`;
  return `M ${from.cx} ${sY} V ${Math.round((sY + eY) / 2)} H ${to.cx} V ${eY}`;
}

export function computeTopologyLayout(config: TopologyConfig = DEFAULT_TOPOLOGY): TopologyLayout {
  const CARD_H = 54;
  const ROW_GAP = 18;
  const HEADER_H = 30;

  const hostCore = config.services.filter((s) => s.layer === "host-core");
  const workloads = config.services.filter((s) => s.layer === "workloads");
  const external = config.services.filter((s) => s.layer === "external");
  const rows = Math.max(Math.ceil(hostCore.length / 3), Math.ceil(workloads.length / 2), 3);
  const layerBoxH = HEADER_H + rows * CARD_H + Math.max(0, rows - 1) * ROW_GAP + 14;
  const hostFrame: RectBox = { x: 160, y: 26, width: 704, height: 28 + layerBoxH + 10 };
  const layerY = hostFrame.y + 28;

  const layerMap = new Map(config.layers.map((l) => [l.id, l]));
  const mkFrame = (
    id: TopologyLayerId,
    fallbackLabel: string,
    fallbackShort: string,
    box: RectBox,
  ): LayoutLayerFrame => {
    const layer = layerMap.get(id);
    return {
      id,
      label: layer?.label ?? fallbackLabel,
      shortLabel: layer?.shortLabel ?? fallbackShort,
      ...(layer?.platform ? { platform: layer.platform } : {}),
      ...(layer?.optional ? { optional: true } : {}),
      ...box,
    };
  };

  const hostCoreFrame = mkFrame("host-core", "Host Core", "HOST CORE", {
    x: 168,
    y: layerY,
    width: 410,
    height: layerBoxH,
  });
  const workloadsFrame = mkFrame("workloads", "Workloads", "WORKLOADS", {
    x: 594,
    y: layerY,
    width: 262,
    height: layerBoxH,
  });
  const externalFrame = mkFrame("external", "External Node", "EXTERNAL NODE", {
    x: 8,
    y: hostFrame.y + hostFrame.height + 16,
    width: 856,
    height: 56,
  });
  const hasExternal = layerMap.has("external") || external.length > 0;
  const layers = hasExternal
    ? [hostCoreFrame, workloadsFrame, externalFrame]
    : [hostCoreFrame, workloadsFrame];

  const nodes: LayoutNode[] = [];
  const addNode = (
    meta: NodeMeta & { id: TopologyNodeId },
    layer: LayoutNode["layer"],
    layerLabel: string,
    box: RectBox,
    removable = false,
  ): void => {
    nodes.push({
      ...meta,
      layer,
      layerLabel,
      ...box,
      cx: box.x + box.width / 2,
      cy: box.y + box.height / 2,
      removable,
    });
  };

  for (const [i, boundary] of config.boundaryNodes.entries()) {
    addNode(boundary, "outside", boundary.layerLabel, {
      x: 8,
      y: layerY + HEADER_H + i * (CARD_H + ROW_GAP),
      width: 120,
      height: CARD_H,
    });
  }

  const placeGrid = (
    items: readonly ServiceDefinition[],
    frame: LayoutLayerFrame,
    cols: number,
  ): void => {
    const colGap = 14;
    const cardW = Math.floor((frame.width - 16 - colGap * (cols - 1)) / cols);
    for (const [i, service] of items.entries()) {
      addNode(
        service,
        service.layer,
        frame.label,
        {
          x: frame.x + 8 + (i % cols) * (cardW + colGap),
          y: frame.y + HEADER_H + Math.floor(i / cols) * (CARD_H + ROW_GAP),
          width: cardW,
          height: CARD_H,
        },
        Boolean(service.removable),
      );
    }
  };

  placeGrid(hostCore, hostCoreFrame, 3);
  placeGrid(workloads, workloadsFrame, 2);

  for (const [i, service] of external.entries()) {
    addNode(
      service,
      service.layer,
      externalFrame.label,
      {
        x: externalFrame.x + 10 + i * 214,
        y: externalFrame.y + 4,
        width: 204,
        height: 48,
      },
      Boolean(service.removable),
    );
  }

  const nodeById = new Map<TopologyNodeId, LayoutNode>(nodes.map((n) => [n.id, n]));
  const edges = config.edges.flatMap((edge) => {
    const fromNode = nodeById.get(edge.from);
    const toNode = nodeById.get(edge.to);
    return fromNode && toNode ? [{ ...edge, d: buildOrthogonalPath(fromNode, toNode, nodes) }] : [];
  });

  return {
    width: 872,
    height: hasExternal
      ? externalFrame.y + externalFrame.height + 8
      : hostFrame.y + hostFrame.height + 10,
    natBoundaryX: 144,
    hostFrame,
    layers,
    nodes,
    nodeById,
    edges,
  };
}

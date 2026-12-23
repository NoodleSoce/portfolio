import type { CollectionEntry } from "astro:content";
import { DOMAIN_LABELS, type ProjectDomain } from "./domains";
import { LAB_SELECTOR_ITEMS } from "./labs";

type ProjectData = CollectionEntry<"projects">["data"];

export type ProjectStatus = ProjectData["status"];

export const STATUS_LABEL = {
  completed: "COMPLETED",
  "in-progress": "IN PROGRESS",
  archived: "ARCHIVED",
} as const satisfies Readonly<Record<ProjectStatus, string>>;

export const STATUS_DOT_TONE = {
  completed: "accent",
  "in-progress": "strong",
  archived: "muted",
} as const satisfies Readonly<Record<ProjectStatus, "accent" | "strong" | "muted">>;

type WorkCategory = "project" | "lab";

type WorkGraphicId = "stm32-mcu" | "server-node" | "robot-chassis" | "stm32-sim" | "robot-sim";

interface WorkStatChip {
  readonly label: string;
  readonly value: string;
}

interface WorkCtaLink {
  readonly label: string;
  readonly href: string;
  readonly kind: "writeup" | "lab";
}

export interface WorkSelectorItem {
  readonly id: string;
  readonly serial: string;
  readonly category: WorkCategory;
  readonly title: string;
  readonly shortTitle: string;
  readonly pillSummary: string;
  readonly spotlightSummary: string;
  readonly domain: ProjectDomain;
  readonly domainLabel: string;
  readonly kindLabel: string;
  readonly statusLabel: string;
  readonly course?: string | undefined;
  readonly highlight: string;
  readonly stats: readonly [WorkStatChip, WorkStatChip, WorkStatChip];
  readonly stack: readonly string[];
  readonly graphic: WorkGraphicId;
  readonly ctas: readonly WorkCtaLink[];
}

interface ProjectSelectorSupplement {
  readonly title: string;
  readonly shortTitle: string;
  readonly pillSummary: string;
  readonly spotlightSummary: string;
  readonly domainLabel: string;
  readonly highlight: string;
  readonly stats: readonly [WorkStatChip, WorkStatChip, WorkStatChip];
  readonly graphic: WorkGraphicId;
  readonly labHref?: string;
}

const PROJECT_ORDER = ["stm32-env-monitor", "debian-home-server", "robot-car"] as const;

type CuratedProjectId = (typeof PROJECT_ORDER)[number];

const PROJECT_SUPPLEMENTS: Readonly<Record<CuratedProjectId, ProjectSelectorSupplement>> = {
  "stm32-env-monitor": {
    title: "STM32L476RG Environmental Monitor",
    shortTitle: "STM32L476RG Monitor",
    pillSummary:
      "Bare-metal C monitor reading temperature, light, and humidity on 12-bit ADC1 to drive a 16×2 LCD, LEDs, and buzzer.",
    spotlightSummary:
      "Direct-register C firmware targeting STM32L476RG (simulated on STM32F401VE in Proteus) that polls TC1047A temperature, inverted APDS-9002 light, and HIH-5030 humidity on 12-bit ADC1, drives four alert LEDs and a 5 V piezo buzzer, and pairs with a browser Rust-WASM behavioral model.",
    domainLabel: DOMAIN_LABELS.embedded,
    highlight: "12-bit ADC1 · 9/9 Proteus states · Paired Rust-WASM lab",
    stats: [
      { label: "ADC / Vref", value: "12-bit · 3.3 V" },
      { label: "Proteus Tests", value: "9 / 9 states" },
      { label: "Sensors & I/O", value: "3 ADC · 16×2 LCD" },
    ],
    graphic: "stm32-mcu",
    labHref: "/labs/stm32-env-monitor",
  },
  "debian-home-server": {
    title: "Self-Hosted Debian Home Server",
    shortTitle: "Debian Home Server",
    pillSummary:
      "In-progress headless Debian 13.8 server on a spare HP EliteBook running native systemd networking and rootless Podman Quadlets.",
    spotlightSummary:
      "Headless Debian 13.8 (Trixie) server on a spare HP EliteBook for private Git, AdGuard DNS, and web tools with zero open router ports. Native systemd handles NetBird, Caddy, and restic backups while rootless Podman Quadlets isolate Authelia SSO, Forgejo, and Beszel. Live power and restore numbers remain TBD pending install.",
    domainLabel: DOMAIN_LABELS.systems,
    highlight: "i5-8265U · 16 GB RAM · 512 GB LUKS · Telemetry TBD",
    stats: [
      { label: "Host Hardware", value: "i5-8265U · 16 GB" },
      { label: "Disk & Log Cap", value: "512 GB · 200M" },
      { label: "Live Telemetry", value: "TBD (In Progress)" },
    ],
    graphic: "server-node",
  },
  "robot-car": {
    title: "3D-Printed Autonomous Robot Car",
    shortTitle: "Autonomous Robot Car",
    pillSummary:
      "Placed 2nd overall out of 700+ students in AUS NGN 110. 3D-printed PLA+ rear-wheel-drive chassis with a modeled Rev 2 closed-loop follow-up.",
    spotlightSummary:
      "Led a 5-person AUS team building a 3D-printed PLA+ robot car for the 13.14 m hairpin track. Competed with open-loop 50 Hz servo PWM timing (stopwatch/video estimate ~4.5–5.5 s; official time unpublished), then followed up with a proposed Rev 2 closed-loop controller modeled in the browser.",
    domainLabel: DOMAIN_LABELS.hardware,
    highlight: "2nd / 700+ students · Est. ~4.5–5.5 s · Modeled Rev 2 lab",
    stats: [
      { label: "NGN 110 Rank", value: "2nd / 700+" },
      { label: "Est. Run Time", value: "~4.5–5.5 s" },
      { label: "Race Weight", value: "~850 g · 13.14 m" },
    ],
    graphic: "robot-chassis",
    labHref: "/labs/robot-car-sim",
  },
};

export function buildWorkSelectorItems(
  publishedProjects: readonly CollectionEntry<"projects">[],
): readonly WorkSelectorItem[] {
  const byId = new Map(publishedProjects.map((entry) => [entry.id, entry]));
  const rawItems: Omit<WorkSelectorItem, "serial">[] = [];

  for (const id of PROJECT_ORDER) {
    const entry = byId.get(id);
    if (!entry) continue;
    const supplement = PROJECT_SUPPLEMENTS[id];
    const ctas: WorkCtaLink[] = [
      { label: "Read Writeup", href: `/projects/${entry.id}`, kind: "writeup" },
    ];
    if (supplement.labHref) {
      ctas.push({ label: "Launch Live Lab", href: supplement.labHref, kind: "lab" });
    }

    rawItems.push({
      id: entry.id,
      category: "project",
      title: supplement.title,
      shortTitle: supplement.shortTitle,
      pillSummary: supplement.pillSummary,
      spotlightSummary: supplement.spotlightSummary,
      domain: entry.data.domain,
      domainLabel: supplement.domainLabel,
      kindLabel: "PROJECT",
      statusLabel: STATUS_LABEL[entry.data.status],
      course: entry.data.course,
      highlight: supplement.highlight,
      stats: supplement.stats,
      stack: entry.data.stack,
      graphic: supplement.graphic,
      ctas,
    });
  }

  for (const lab of LAB_SELECTOR_ITEMS) {
    rawItems.push(lab);
  }

  return rawItems.map((item, index) => ({
    ...item,
    serial: String(index + 1).padStart(2, "0"),
  }));
}

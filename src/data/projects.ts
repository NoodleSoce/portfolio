import type { CollectionEntry } from "astro:content";
import robotCarBench from "@assets/media/robot-car-bench.jpeg";
import stm32ProteusSim from "@assets/media/stm32-proteus-sim.png";
import type { ImageMetadata } from "astro";
import { DOMAIN_LABELS, type ProjectDomain } from "./domains";
import { getLabHref, LABS, type LabGraphicId, type LabId } from "./labs";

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

export type WorkGraphicId = "stm32-mcu" | "server-node" | "robot-chassis" | LabGraphicId;

interface WorkStatChip {
  readonly label: string;
  readonly value: string;
}

interface WorkCtaLink {
  readonly label: string;
  readonly href: string;
  readonly kind: "writeup" | "lab";
}

export interface WorkPreviewImage {
  readonly src: ImageMetadata;
  readonly alt: string;
  readonly caption?: string;
}

interface ProjectWorkbenchDetails {
  readonly benchLabel: string;
  readonly mobileSubtitle: string;
  readonly graphic: WorkGraphicId;
  readonly title: string;
  readonly summary: string;
  readonly specs: readonly string[];
  readonly links: readonly WorkCtaLink[];
}

export interface WorkSelectorItem {
  readonly id: string;
  readonly serial: string;
  readonly category: WorkCategory;
  readonly title: string;
  readonly pillSummary: string;
  readonly spotlightSummary: string;
  readonly domain: ProjectDomain;
  readonly domainLabel: string;
  readonly accentHue?: number | undefined;
  readonly kindLabel: string;
  readonly statusLabel: string;
  readonly course?: string | undefined;
  readonly highlight: string;
  readonly stats: readonly [WorkStatChip, WorkStatChip, WorkStatChip];
  readonly stack: readonly string[];
  readonly graphic: WorkGraphicId;
  readonly previewImage?: WorkPreviewImage | undefined;
  readonly ctas: readonly WorkCtaLink[];
}

interface ProjectSelectorSupplement {
  readonly title?: string;
  readonly workbenchLabel: string;
  readonly workbenchSubtitle: string;
  readonly pillSummary: string;
  readonly spotlightSummary: string;
  readonly highlightItems: readonly string[];
  readonly stats: readonly [WorkStatChip, WorkStatChip, WorkStatChip];
  readonly graphic: WorkGraphicId;
  readonly previewImage?: WorkPreviewImage;
  readonly labId?: LabId;
}

const PROJECT_ORDER = ["stm32-env-monitor", "robot-car", "debian-home-server"] as const;

type CuratedProjectId = (typeof PROJECT_ORDER)[number];

const PROJECT_SUPPLEMENTS: Readonly<Record<CuratedProjectId, ProjectSelectorSupplement>> = {
  "stm32-env-monitor": {
    title: "STM32L476RG Environmental Monitor",
    workbenchLabel: "STM32L476RG",
    workbenchSubtitle: "COE 241L · Rust-WASM Lab",
    pillSummary:
      "Bare-metal C monitor reading temperature, light, and humidity on 12-bit ADC1 to drive a 16×2 LCD, LEDs, and buzzer.",
    spotlightSummary:
      "Direct-register C firmware targeting STM32L476RG (simulated on STM32F401VE in Proteus) that polls TC1047A temperature, inverted APDS-9002 light, and HIH-5030 humidity on 12-bit ADC1, drives four alert LEDs and a 5 V piezo buzzer, and pairs with a browser Rust-WASM behavioral model.",
    highlightItems: ["12-bit ADC1", "9/9 Proteus states", "Paired Rust-WASM lab"],
    stats: [
      { label: "ADC / Vref", value: "12-bit · 3.3 V" },
      { label: "Proteus Tests", value: "9 / 9 states" },
      { label: "Sensors & I/O", value: "3 ADC · 16×2 LCD" },
    ],
    graphic: "stm32-mcu",
    previewImage: {
      src: stm32ProteusSim,
      alt: "Proteus simulation schematic of the STM32 environmental monitor showing TC1047A, APDS-9002, and HIH-5030 sensors, LM016L LCD reading 114.71 F / High, LEDs, buttons, and piezo buzzer driver.",
      caption: "FIG 01 // Proteus simulation (STM32F401VE compat layer)",
    },
    labId: "lab-stm32-env-monitor",
  },
  "robot-car": {
    workbenchLabel: "Robot Car",
    workbenchSubtitle: "NGN 110 · 2nd / 700+",
    pillSummary:
      "Led a 5-person team to 2nd overall out of 700+ students in AUS NGN 110. 3D-printed PLA+ rear-wheel-drive chassis with a modeled Rev 2 closed-loop follow-up.",
    spotlightSummary:
      "Led a 5-person AUS team building a 3D-printed PLA+ robot car for the 13.14 m hairpin track. Competed with open-loop 50 Hz servo PWM timing (stopwatch/video estimate ~4.5–5.5 s; official time unpublished), then followed up with a proposed Rev 2 closed-loop controller modeled in the browser.",
    highlightItems: ["2nd / 700+ students", "Est. ~4.5–5.5 s", "Modeled Rev 2 lab"],
    stats: [
      { label: "NGN 110 Rank", value: "2nd / 700+" },
      { label: "Est. Run Time", value: "~4.5–5.5 s" },
      { label: "Race Weight", value: "~850 g · 13.14 m" },
    ],
    graphic: "robot-chassis",
    previewImage: {
      src: robotCarBench,
      alt: "Bench photograph of the 3D-printed PLA+ robot car showing the ELEGOO UNO R3 beneath the perfboard harness, 4200 mAh 3S LiPo, MG90S servo, and A2212 1000KV brushless rear drive.",
      caption: "FIG 01 // Competition chassis bench photo",
    },
    labId: "lab-robot-car-sim",
  },
  "debian-home-server": {
    workbenchLabel: "Debian Server",
    workbenchSubtitle: "Debian 13.8 · In Progress",
    pillSummary:
      "In-progress headless Debian 13.8 server on a spare HP EliteBook running native systemd networking and rootless Podman Quadlets.",
    spotlightSummary:
      "Headless Debian 13.8 (Trixie) server on a spare HP EliteBook for private Git, AdGuard DNS, and web tools with zero open router ports. Native systemd handles NetBird, Caddy, and restic backups while rootless Podman Quadlets isolate Authelia SSO, Forgejo, and Beszel. Live power and restore numbers remain TBD pending install.",
    highlightItems: ["i5-8265U · 16 GB RAM", "512 GB LUKS", "Telemetry TBD"],
    stats: [
      { label: "Host Hardware", value: "i5-8265U · 16 GB" },
      { label: "Disk & Log Cap", value: "512 GB · 200M" },
      { label: "Live Telemetry", value: "TBD (In Progress)" },
    ],
    graphic: "server-node",
  },
};

function isCuratedProjectId(id: string): id is CuratedProjectId {
  return id in PROJECT_SUPPLEMENTS;
}

function getProjectSortRank(entry: CollectionEntry<"projects">): number {
  if (entry.data.order !== undefined) {
    return entry.data.order;
  }
  const curatedIndex = PROJECT_ORDER.indexOf(entry.id as CuratedProjectId);
  return curatedIndex === -1 ? Number.POSITIVE_INFINITY : curatedIndex + 1;
}

export function sortProjects(
  entries: readonly CollectionEntry<"projects">[],
): CollectionEntry<"projects">[] {
  return [...entries].sort(
    (a, b) =>
      getProjectSortRank(a) - getProjectSortRank(b) ||
      b.data.date.getTime() - a.data.date.getTime() ||
      a.id.localeCompare(b.id),
  );
}

function buildProjectCtas(
  entry: CollectionEntry<"projects">,
  labId?: LabId,
): readonly WorkCtaLink[] {
  const ctas: WorkCtaLink[] = [
    { label: "Read Writeup", href: `/projects/${entry.id}`, kind: "writeup" },
  ];
  const labHref = labId ? getLabHref(labId) : undefined;
  if (labHref) {
    ctas.push({ label: "Launch Live Lab", href: labHref, kind: "lab" });
  }
  return ctas;
}

export function getProjectPreviewImage(id: string): WorkPreviewImage | undefined {
  if (!isCuratedProjectId(id)) {
    return undefined;
  }
  return PROJECT_SUPPLEMENTS[id].previewImage;
}

export function getProjectWorkbenchDetails(
  entry: CollectionEntry<"projects">,
): ProjectWorkbenchDetails {
  if (!isCuratedProjectId(entry.id)) {
    return {
      benchLabel: entry.data.title,
      mobileSubtitle: `${entry.data.course ?? DOMAIN_LABELS[entry.data.domain]} · ${STATUS_LABEL[entry.data.status]}`,
      graphic: "stm32-mcu",
      title: entry.data.title,
      summary: entry.data.summary,
      specs: entry.data.stack.slice(0, 3),
      links: buildProjectCtas(entry),
    };
  }
  const supplement = PROJECT_SUPPLEMENTS[entry.id];
  return {
    benchLabel: supplement.workbenchLabel,
    mobileSubtitle: supplement.workbenchSubtitle,
    graphic: supplement.graphic,
    title: supplement.title ?? entry.data.title,
    summary: supplement.spotlightSummary,
    specs: supplement.highlightItems,
    links: buildProjectCtas(entry, supplement.labId),
  };
}

export function buildWorkSelectorItems(
  publishedProjects: readonly CollectionEntry<"projects">[],
): readonly WorkSelectorItem[] {
  const orderedProjects = sortProjects(publishedProjects);
  const rawItems: Omit<WorkSelectorItem, "serial">[] = [];

  for (const entry of orderedProjects) {
    if (!isCuratedProjectId(entry.id)) continue;
    const supplement = PROJECT_SUPPLEMENTS[entry.id];

    rawItems.push({
      id: entry.id,
      category: "project",
      title: supplement.title ?? entry.data.title,
      pillSummary: supplement.pillSummary,
      spotlightSummary: supplement.spotlightSummary,
      domain: entry.data.domain,
      domainLabel: DOMAIN_LABELS[entry.data.domain],
      accentHue: entry.data.accentHue,
      kindLabel: "PROJECT",
      statusLabel: STATUS_LABEL[entry.data.status],
      course: entry.data.course,
      highlight: supplement.highlightItems.join(" · "),
      stats: supplement.stats,
      stack: entry.data.stack,
      graphic: supplement.graphic,
      previewImage: supplement.previewImage,
      ctas: buildProjectCtas(entry, supplement.labId),
    });
  }

  for (const lab of LABS) {
    rawItems.push({
      id: lab.id,
      category: "lab",
      title: lab.selectorTitle,
      pillSummary: lab.pillSummary,
      spotlightSummary: lab.spotlightSummary,
      domain: lab.domain,
      domainLabel: DOMAIN_LABELS[lab.domain],
      kindLabel: "LIVE LAB",
      statusLabel: lab.statusLabel,
      course: lab.course,
      highlight: lab.highlight,
      stats: lab.stats,
      stack: lab.stack,
      graphic: lab.graphic,
      ctas: [
        { label: "Launch Live Lab", href: lab.href, kind: "lab" },
        { label: "Read Writeup", href: lab.writeupHref, kind: "writeup" },
      ],
    });
  }

  return rawItems.map((item, index) => ({
    ...item,
    serial: String(index + 1).padStart(2, "0"),
  }));
}

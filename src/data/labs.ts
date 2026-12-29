import type { ProjectDomain } from "./domains";

export type LabId = "lab-stm32-env-monitor" | "lab-robot-car-sim" | "lab-debian-home-server";
export type LabGraphicId = "stm32-sim" | "robot-sim" | "server-sim";

interface LabStatChip {
  readonly label: string;
  readonly value: string;
}

export interface LabEntry {
  readonly id: LabId;
  readonly href: string;
  readonly writeupHref: string;
  readonly title: string;
  readonly benchLabel: string;
  readonly selectorTitle: string;
  readonly summary: string;
  readonly pillSummary: string;
  readonly spotlightSummary: string;
  readonly domain: ProjectDomain;
  readonly course: string;
  readonly runtime: string;
  readonly statusLabel: string;
  readonly highlight: string;
  readonly stats: readonly [LabStatChip, LabStatChip, LabStatChip];
  readonly stack: readonly string[];
  readonly graphic: LabGraphicId;
}

export const LABS: readonly LabEntry[] = [
  {
    id: "lab-stm32-env-monitor",
    href: "/labs/stm32-env-monitor",
    writeupHref: "/projects/stm32-env-monitor",
    title: "STM32L476RG Environmental Monitor (Rust-WASM)",
    benchLabel: "STM32 Env Lab",
    selectorTitle: "STM32L476RG Environmental Monitor Lab",
    summary:
      "Hand-ported Rust-WASM behavioral model of the COE 241L STM32L476RG monitor. Adjust temperature, light, and humidity sliders, press the buttons, watch the 16×2 LCD and alert LEDs, and compare Delay(500) lag against 16 ms polling.",
    pillSummary:
      "Hand-ported no_std Rust-WASM behavioral model of the STM32L476RG monitor. Test thresholds, 30.0% RH rounding, and Delay(500) vs 16 ms polling.",
    spotlightSummary:
      "Hand-ported no_std Rust-WASM behavioral model of the COE 241L firmware running locally in the browser. Sweep temperature, light, and humidity inputs, trigger ADC code 1402 at 30.0% RH (29.998% Low), and compare blocking Delay(500) lag against simulated 16 ms polling.",
    domain: "embedded",
    course: "COE 241L",
    runtime: "RUST-WASM",
    statusLabel: "RUST-WASM",
    highlight: "no_std Rust-WASM · 500 ms vs 16 ms polling · ADC 1402 edge",
    stats: [
      { label: "Model Engine", value: "no_std Rust-WASM" },
      { label: "Loop Compare", value: "500 ms vs 16 ms" },
      { label: "30.0% RH Edge", value: "ADC 1402 → Low" },
    ],
    stack: ["Rust no_std", "WebAssembly", "STM32L476RG", "ADC1 / GPIO", "HD44780 LCD"],
    graphic: "stm32-sim",
  },
  {
    id: "lab-robot-car-sim",
    href: "/labs/robot-car-sim",
    writeupHref: "/projects/robot-car",
    title: "Robot Car Hairpin Simulator (Projected 3D)",
    benchLabel: "Robot Car Sim",
    selectorTitle: "Robot Car Simulator",
    summary:
      "Browser physics simulation of the 13.14 m NGN 110 hairpin track. Race the competition's timed open-loop car against a proposed Rev 2 closed-loop controller across changes in weight, tire grip, steering play, and battery charge.",
    pillSummary:
      "Browser physics simulator for the 13.14 m hairpin track racing the timed open-loop car against a proposed Rev 2 closed-loop design.",
    spotlightSummary:
      "Projected 3D browser simulator comparing the competition's timed open-loop car against a proposed Rev 2 closed-loop controller (modeled in software, not built on physical hardware). Adjust tire grip, steering play, 850 g vs 575 g weight, and battery charge to explore where fixed timing breaks down.",
    domain: "hardware",
    course: "NGN 110",
    runtime: "TS / CANVAS 3D",
    statusLabel: "CANVAS 3D",
    highlight: "240 Hz bicycle model · Open-loop vs proposed Rev 2 · 850 g / 575 g",
    stats: [
      { label: "Physics Step", value: "240 Hz Bicycle" },
      { label: "Proposed Rev 2", value: "100 Hz PI + Yaw" },
      { label: "Mass Presets", value: "850 g vs 575 g" },
    ],
    stack: [
      "TypeScript",
      "Canvas 2D 3D",
      "Bicycle Model",
      "100 Hz PI + Yaw Hold",
      "Deterministic PRNG",
    ],
    graphic: "robot-sim",
  },
  {
    id: "lab-debian-home-server",
    href: "/labs/debian-home-server",
    writeupHref: "/projects/debian-home-server",
    title: "Debian Home Server Architecture Lab (TS / SVG)",
    benchLabel: "Debian Server Lab",
    selectorTitle: "Debian Home Server Architecture Lab",
    summary:
      "Data-driven architecture and failure-mode bench for the headless Debian 13.8 EliteBook server. Trace zero-port WireGuard traffic, CrowdSec drops, rootless Podman rollbacks, 200M journald log caps, and the planned Pi 5 alert node.",
    pillSummary:
      "Interactive architecture and failure-mode bench modeling zero-port WireGuard routing, CrowdSec drops, Quadlet rollbacks, 200M log caps, and LUKS stalls.",
    spotlightSummary:
      "Deterministic TypeScript and inline SVG model of the headless Debian 13.8 EliteBook stack. Step through five failure and traffic scenarios and toggle CrowdSec, the 200M journald cap, and the planned Raspberry Pi 5 monitor while keeping live host telemetry honestly marked TBD.",
    domain: "systems",
    course: "SELF-HOSTED",
    runtime: "TS / SVG",
    statusLabel: "TS / SVG",
    highlight: "5 failure scenarios · CrowdSec IPS · 200M log cap · Pi 5 toggle",
    stats: [
      { label: "Scenarios", value: "5 Failure Modes" },
      { label: "Host / Apps", value: "systemd + Quadlets" },
      { label: "Live Telemetry", value: "TBD (Modeled)" },
    ],
    stack: ["TypeScript", "Inline SVG", "Debian 13.8", "CrowdSec", "Podman Quadlets"],
    graphic: "server-sim",
  },
];

const LAB_BY_ID: ReadonlyMap<LabId, LabEntry> = new Map(LABS.map((lab) => [lab.id, lab]));

export function getLabById(id: LabId): LabEntry | undefined {
  return LAB_BY_ID.get(id);
}

export function getLabHref(id: LabId): string | undefined {
  return LAB_BY_ID.get(id)?.href;
}

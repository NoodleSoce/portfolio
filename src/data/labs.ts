import { DOMAIN_LABELS } from "./domains";
import type { WorkSelectorItem } from "./projects";

interface LabEntry {
  readonly href: string;
  readonly title: string;
  readonly summary: string;
  readonly domain: string;
  readonly course: string;
  readonly runtime: string;
  readonly stack: readonly string[];
}

export const LABS: readonly LabEntry[] = [
  {
    href: "/labs/stm32-env-monitor",
    title: "STM32 Environmental Monitor (Rust-WASM)",
    summary:
      "Hand-ported Rust-WASM behavioral model of the COE 241L STM32L476RG monitor. Adjust temperature, light, and humidity sliders, press the buttons, watch the 16×2 LCD and alert LEDs, and compare Delay(500) lag against 16 ms polling.",
    domain: "embedded",
    course: "COE 241L",
    runtime: "RUST-WASM",
    stack: ["Rust no_std", "WebAssembly", "STM32L476RG", "ADC1 / GPIO", "HD44780 LCD"],
  },
  {
    href: "/labs/robot-car-sim",
    title: "Robot Car Hairpin Simulator (Projected 3D)",
    summary:
      "Browser physics simulation of the 13.14 m NGN 110 hairpin track. Race the competition's timed open-loop car against a proposed Rev 2 closed-loop controller as you change weight, tire grip, steering play, and battery charge.",
    domain: "controls",
    course: "NGN 110",
    runtime: "TS / CANVAS 3D",
    stack: [
      "TypeScript",
      "Canvas 2D 3D",
      "Bicycle Model",
      "100 Hz PI + Yaw Hold",
      "Deterministic PRNG",
    ],
  },
];

export const LAB_SELECTOR_ITEMS: readonly Omit<WorkSelectorItem, "serial">[] = [
  {
    id: "lab-stm32-env-monitor",
    category: "lab",
    title: "STM32 Environmental Monitor Simulator",
    shortTitle: "STM32 WASM Bench",
    pillSummary:
      "Hand-ported no_std Rust-WASM behavioral model of the STM32L476RG monitor. Test thresholds, 30.0% RH rounding, and Delay(500) vs 16 ms polling.",
    spotlightSummary:
      "Hand-ported no_std Rust-WASM behavioral model of the COE 241L firmware running locally in your browser. Sweep temperature, light, and humidity inputs, trigger ADC code 1402 at 30.0% RH (29.998% Low), and compare blocking Delay(500) lag against simulated 16 ms polling.",
    domain: "embedded",
    domainLabel: DOMAIN_LABELS.embedded,
    kindLabel: "LIVE LAB",
    statusLabel: "RUST-WASM",
    course: "COE 241L",
    highlight: "no_std Rust-WASM · 500 ms vs 16 ms polling · ADC 1402 edge",
    stats: [
      { label: "Model Engine", value: "no_std Rust-WASM" },
      { label: "Loop Compare", value: "500 ms vs 16 ms" },
      { label: "30.0% RH Edge", value: "ADC 1402 → Low" },
    ],
    stack: ["Rust no_std", "WebAssembly", "STM32L476RG", "ADC1 / GPIO", "HD44780 LCD"],
    graphic: "stm32-sim",
    ctas: [
      { label: "Launch Live Lab", href: "/labs/stm32-env-monitor", kind: "lab" },
      { label: "Read Writeup", href: "/projects/stm32-env-monitor", kind: "writeup" },
    ],
  },
  {
    id: "lab-robot-car-sim",
    category: "lab",
    title: "Robot Car Simulator",
    shortTitle: "Hairpin Sim Bench",
    pillSummary:
      "Browser physics simulator for the 13.14 m hairpin track racing the timed open-loop car against a proposed Rev 2 closed-loop design.",
    spotlightSummary:
      "Projected 3D browser simulator comparing the competition's timed open-loop car against a proposed Rev 2 closed-loop controller (modeled in software, not built on physical hardware). Adjust tire grip, steering play, 850 g vs 575 g weight, and battery charge to explore where fixed timing breaks down.",
    domain: "hardware",
    domainLabel: DOMAIN_LABELS.hardware,
    kindLabel: "LIVE LAB",
    statusLabel: "CANVAS 3D",
    course: "NGN 110",
    highlight: "240 Hz bicycle model · Open-loop vs proposed Rev 2 · 850 g / 575 g",
    stats: [
      { label: "Physics Step", value: "240 Hz Bicycle" },
      { label: "Proposed Rev 2", value: "100 Hz PI + Yaw" },
      { label: "Mass Presets", value: "850 g vs 575 g" },
    ],
    stack: ["TypeScript", "Canvas 2D 3D", "Bicycle Model", "100 Hz PI + Yaw Hold"],
    graphic: "robot-sim",
    ctas: [
      { label: "Launch Live Lab", href: "/labs/robot-car-sim", kind: "lab" },
      { label: "Read Writeup", href: "/projects/robot-car", kind: "writeup" },
    ],
  },
];

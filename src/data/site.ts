export interface NavLink {
  readonly label: string;
  readonly href: string;
}

export interface ContactChannel {
  readonly label: string;
  readonly value: string;
  readonly href?: string;
}

export interface FocusArea {
  readonly code: string;
  readonly title: string;
  readonly summary: string;
  readonly stack: readonly string[];
}

export interface BuildLogModule {
  readonly id: string;
  readonly route: string;
  readonly title: string;
  readonly description: string;
  readonly status: "LIVE" | "QUEUED";
}

export const SITE = {
  name: "Omar Hamdan",
  handle: "OH // COE",
  title: "Omar Hamdan — Computer Engineering",
  description:
    "Computer Engineering junior at the American University of Sharjah (AUS), UAE. Embedded systems, digital hardware, and systems software. Targeting Summer 2027 COE 497 internships.",
  institution: "American University of Sharjah (AUS)",
  location: "Sharjah, UAE",
  program: "B.S. Computer Engineering · Junior",
  targetRole: "Summer 2027 · COE 497 Internship",
  statusLine: "ACTIVE BUILD // SLICE 1A",
} as const;

export const NAV_LINKS: readonly NavLink[] = [
  { label: "Overview", href: "/#overview" },
  { label: "Focus", href: "/#focus" },
  { label: "Build Log", href: "/#roadmap" },
];

export const CONTACT_CHANNELS: readonly ContactChannel[] = [
  {
    label: "Email",
    value: "TODO: add contact email",
    // TODO: set href to "mailto:<your-address>" and update value
  },
  {
    label: "GitHub",
    value: "TODO: add GitHub handle",
    // TODO: set href to "https://github.com/<your-handle>" and update value
  },
  {
    label: "LinkedIn",
    value: "TODO: add LinkedIn profile",
    // TODO: set href to "https://www.linkedin.com/in/<your-slug>" and update value
  },
];

export const FOCUS_AREAS: readonly FocusArea[] = [
  {
    code: "01 // EMBEDDED",
    title: "Embedded Systems",
    summary:
      "Bare-metal firmware, deterministic interrupt handling, peripheral bring-up, and serial bus diagnostics.",
    stack: ["C", "C++", "SPI / I2C / UART", "RTOS"],
  },
  {
    code: "02 // HARDWARE",
    title: "Digital Hardware",
    summary:
      "RTL design, synchronous state machines, timing constraints, and verification from simulation to FPGA.",
    stack: ["Verilog", "SystemVerilog", "Timing Analysis", "FPGA"],
  },
  {
    code: "03 // SYSTEMS",
    title: "Systems Software",
    summary:
      "Memory-safe tooling, low-level diagnostics, Linux userland utilities, and reproducible build pipelines.",
    stack: ["Rust", "TypeScript", "Linux", "WASM"],
  },
];

export const BUILD_LOG: readonly BuildLogModule[] = [
  {
    id: "M1-1A",
    route: "/",
    title: "Drafting Bench Foundation",
    description:
      "Astro 7 static MPA shell, OKLCH light/dark token system, strict CSP, and base navigation chrome.",
    status: "LIVE",
  },
  {
    id: "M2",
    route: "/projects (upcoming)",
    title: "Engineering Case Studies",
    description:
      "Technical write-ups covering hardware, firmware, and systems work with reproducible measurements.",
    status: "QUEUED",
  },
  {
    id: "M3",
    route: "Live Bench (upcoming)",
    title: "Interactive Signal Instruments",
    description:
      "Always-dark oscilloscope and logic-trace canvas surfaces for interactive hardware demonstrations.",
    status: "QUEUED",
  },
  {
    id: "M4",
    route: "Typst & Tools (upcoming)",
    title: "Command Palette & CV Pipeline",
    description:
      "Keyboard-first navigation palette and deterministic Typst resume generation tied to project data.",
    status: "QUEUED",
  },
];

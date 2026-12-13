export interface NavLink {
  readonly label: string;
  readonly href: string;
  readonly description: string;
}

export interface ContactChannel {
  readonly label: string;
  readonly value: string;
  readonly href?: string;
}

export const SITE = {
  name: "Omar Hamdan",
  handle: "OH // COE",
  title: "Omar Hamdan — Computer Engineering",
  description:
    "Computer Engineering student at the American University of Sharjah (AUS), Sharjah, UAE.",
  institution: "American University of Sharjah (AUS)",
  location: "Sharjah, UAE",
  program: "B.S. Computer Engineering · Junior",
  targetRole: "Summer 2027 · COE 497 Internship",
  statusLine: "In Progress",
} as const;

export const NAV_LINKS: readonly NavLink[] = [
  {
    label: "Projects",
    href: "/projects",
    description: "Hardware and software builds with schematics, code, and measurements.",
  },
  {
    label: "Labs",
    href: "/labs",
    description: "Small interactive experiments and tools.",
  },
  {
    label: "Notes",
    href: "/notes",
    description: "Working notes on Linux, C, circuits, and tooling.",
  },
  {
    label: "Papers",
    href: "/papers",
    description: "Course reports and technical write-ups.",
  },
  {
    label: "About",
    href: "/about",
    description: "Background, coursework, and contact.",
  },
];

export const CONTACT_CHANNELS: readonly ContactChannel[] = [
  {
    label: "Email",
    value: "omarmaherh@tutamail.com",
    href: "mailto:omarmaherh@tutamail.com",
  },
  {
    label: "GitHub",
    value: "github.com/NoodleSoce",
    href: "https://github.com/NoodleSoce",
  },
];

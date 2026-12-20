export interface NavLink {
  readonly label: string;
  readonly href: string;
  readonly description: string;
  readonly showOnHome?: boolean;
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
    "Third-year Computer Engineering student at AUS writing bare-metal STM32 firmware and running self-hosted Debian Linux systems. Seeking an 8-week Summer 2027 engineering internship.",
  institution: "American University of Sharjah (AUS)",
  location: "Dubai, UAE",
  program: "B.S. Computer Engineering · Expected May 2028",
  targetRole: "Summer 2027 · COE 497 Internship",
  statusLine: "Seeking Summer 2027 Internship (COE 497)",
  cvHref: "/omar-hamdan-cv.pdf",
  githubHref: "https://github.com/NoodleSoce",
  portfolioUrl: "https://portfolio.omarmaherh.workers.dev",
} as const;

export const NAV_LINKS: readonly NavLink[] = [
  {
    label: "Projects",
    href: "/projects",
    description:
      "Datasheets for bare-metal STM32 firmware, a self-hosted Debian server, and an autonomous robot car.",
    showOnHome: true,
  },
  {
    label: "Labs",
    href: "/labs",
    description:
      "Interactive browser tools, starting with a Rust-WASM behavioral model of the STM32 environmental monitor.",
    showOnHome: true,
  },
  {
    label: "About",
    href: "/about",
    description: "AUS coursework, technical stack, competition results, and a one-page public CV.",
    showOnHome: true,
  },
];

export const HOME_SECTIONS: readonly NavLink[] = NAV_LINKS.filter((item) => item.showOnHome);

export const CONTACT_CHANNELS: readonly ContactChannel[] = [
  {
    label: "CV",
    value: "omar-hamdan-cv.pdf",
    href: "/omar-hamdan-cv.pdf",
  },
  {
    label: "GitHub",
    value: "github.com/NoodleSoce",
    href: "https://github.com/NoodleSoce",
  },
  {
    label: "Portfolio",
    value: "portfolio.omarmaherh.workers.dev",
    href: "https://portfolio.omarmaherh.workers.dev",
  },
];

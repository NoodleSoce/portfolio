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
    "Third-year Computer Engineering student at AUS building STM32 firmware, a self-hosted Debian server, and an autonomous robot car (2nd of 700+). Seeking an 8-week Summer 2027 internship.",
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
      "Writeups for an STM32 environmental monitor, a Debian home server, and a 3D-printed robot car.",
    showOnHome: true,
  },
  {
    label: "Labs",
    href: "/labs",
    description:
      "Interactive browser simulators for the STM32 monitor and the robot car hairpin track.",
    showOnHome: true,
  },
  {
    label: "About",
    href: "/about",
    description: "Coursework at AUS, tools I use, competition results, and my one-page CV.",
    showOnHome: true,
  },
];

export const HOME_SECTIONS: readonly NavLink[] = NAV_LINKS.filter((item) => item.showOnHome);

export const CONTACT_CHANNELS: readonly ContactChannel[] = [
  {
    label: "Email",
    value: "omarmaherh@tutamail.com",
    href: "mailto:omarmaherh@tutamail.com",
  },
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
];

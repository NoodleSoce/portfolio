import type { CollectionEntry } from "astro:content";

type ProjectData = CollectionEntry<"projects">["data"];

export type ProjectDomain = ProjectData["domain"];

export interface DomainAccentTokens {
  readonly hue: number;
  readonly lLight: number;
  readonly cLight: number;
  readonly textLLight: number;
  readonly textCLight: number;
  readonly lDark: number;
  readonly cDark: number;
}

export const DOMAIN_LABELS = {
  embedded: "EMBEDDED",
  systems: "SYSTEMS",
  networks: "NETWORKS",
  hardware: "HARDWARE",
  software: "SOFTWARE",
} as const satisfies Readonly<Record<ProjectDomain, string>>;

export const DOMAIN_ACCENT_TOKENS = {
  embedded: {
    hue: 178,
    lLight: 0.48,
    cLight: 0.08,
    textLLight: 0.48,
    textCLight: 0.08,
    lDark: 0.78,
    cDark: 0.13,
  },
  systems: {
    hue: 235,
    lLight: 0.48,
    cLight: 0.09,
    textLLight: 0.48,
    textCLight: 0.09,
    lDark: 0.78,
    cDark: 0.1,
  },
  networks: {
    hue: 220,
    lLight: 0.48,
    cLight: 0.09,
    textLLight: 0.48,
    textCLight: 0.09,
    lDark: 0.78,
    cDark: 0.11,
  },
  hardware: {
    hue: 38,
    lLight: 0.61,
    cLight: 0.19,
    textLLight: 0.5,
    textCLight: 0.155,
    lDark: 0.72,
    cDark: 0.175,
  },
  software: {
    hue: 270,
    lLight: 0.48,
    cLight: 0.1,
    textLLight: 0.48,
    textCLight: 0.1,
    lDark: 0.78,
    cDark: 0.11,
  },
} as const satisfies Readonly<Record<ProjectDomain, DomainAccentTokens>>;

export function getDomainAccentStyle(domain: ProjectDomain): string {
  const token = DOMAIN_ACCENT_TOKENS[domain];
  return [
    `--item-hue: ${token.hue}`,
    `--item-l-light: ${token.lLight}`,
    `--item-c-light: ${token.cLight}`,
    `--item-text-l-light: ${token.textLLight}`,
    `--item-text-c-light: ${token.textCLight}`,
    `--item-l-dark: ${token.lDark}`,
    `--item-c-dark: ${token.cDark}`,
  ].join("; ");
}

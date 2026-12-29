import type { CollectionEntry } from "astro:content";

type ProjectData = CollectionEntry<"projects">["data"];

export type ProjectDomain = ProjectData["domain"];

interface DomainAccentTokens {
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
    lLight: 0.46,
    cLight: 0.08,
    textLLight: 0.425,
    textCLight: 0.075,
    lDark: 0.785,
    cDark: 0.13,
  },
  systems: {
    hue: 235,
    lLight: 0.465,
    cLight: 0.095,
    textLLight: 0.43,
    textCLight: 0.09,
    lDark: 0.785,
    cDark: 0.11,
  },
  networks: {
    hue: 204,
    lLight: 0.465,
    cLight: 0.072,
    textLLight: 0.43,
    textCLight: 0.068,
    lDark: 0.795,
    cDark: 0.115,
  },
  hardware: {
    hue: 38,
    lLight: 0.605,
    cLight: 0.19,
    textLLight: 0.485,
    textCLight: 0.152,
    lDark: 0.73,
    cDark: 0.162,
  },
  software: {
    hue: 290,
    lLight: 0.465,
    cLight: 0.14,
    textLLight: 0.43,
    textCLight: 0.135,
    lDark: 0.79,
    cDark: 0.108,
  },
} as const satisfies Readonly<Record<ProjectDomain, DomainAccentTokens>>;

export function getDomainAccentStyle(domain: ProjectDomain, hueOverride?: number): string {
  const token = DOMAIN_ACCENT_TOKENS[domain];
  const hue = hueOverride ?? token.hue;
  return [
    `--domain-hue: ${hue}`,
    `--domain-l-light: ${token.lLight}`,
    `--domain-c-light: ${token.cLight}`,
    `--domain-text-l-light: ${token.textLLight}`,
    `--domain-text-c-light: ${token.textCLight}`,
    `--domain-l-dark: ${token.lDark}`,
    `--domain-c-dark: ${token.cDark}`,
  ].join("; ");
}

import type { CollectionEntry } from "astro:content";

type ProjectData = CollectionEntry<"projects">["data"];

export type ProjectDomain = ProjectData["domain"];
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

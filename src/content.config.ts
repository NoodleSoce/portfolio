import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const projects = defineCollection({
  loader: glob({
    pattern: "**/*.{md,mdx}",
    base: "./src/content/projects",
  }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    date: z.coerce.date(),
    domain: z.enum(["embedded", "systems", "networks", "hardware", "software"]),
    course: z.string().optional(),
    status: z.enum(["completed", "in-progress", "archived"]),
    stack: z.array(z.string()).min(1),
    order: z.number().int().positive().optional(),
    repoUrl: z.url().optional(),
    labHref: z.string().startsWith("/").optional(),
    labLabel: z.string().optional(),
    impact: z
      .array(
        z.object({
          label: z.string(),
          value: z.string(),
        }),
      )
      .min(2)
      .max(4)
      .optional(),
    accentHue: z.number().min(0).max(360).optional(),
    featured: z.boolean().default(false),
    draft: z.boolean().default(false),
  }),
});

export const collections = { projects };

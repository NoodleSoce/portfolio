// @ts-check
import { satteri } from "@astrojs/markdown-satteri";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, fontProviders } from "astro/config";
import { katexHastPlugin, tableScrollWrapperPlugin } from "./src/lib/markdown-plugins.mjs";

export default defineConfig({
  site: "https://portfolio.omarmaherh.workers.dev",
  output: "static",
  integrations: [
    mdx(),
    sitemap({
      filter: (page) => !page.includes("/404"),
    }),
  ],
  fonts: [
    {
      provider: fontProviders.npm({ remote: false }),
      name: "IBM Plex Sans",
      cssVariable: "--font-ibm-plex-sans",
      weights: [400, 500, 600],
      styles: ["normal"],
      subsets: ["latin"],
      formats: ["woff2"],
      fallbacks: ["ui-sans-serif", "system-ui", "sans-serif"],
      options: {
        package: "@fontsource/ibm-plex-sans",
      },
    },
    {
      provider: fontProviders.npm({ remote: false }),
      name: "IBM Plex Sans",
      cssVariable: "--font-ibm-plex-sans",
      weights: [400],
      styles: ["italic"],
      subsets: ["latin"],
      formats: ["woff2"],
      fallbacks: ["ui-sans-serif", "system-ui", "sans-serif"],
      options: {
        package: "@fontsource/ibm-plex-sans",
      },
    },
    {
      provider: fontProviders.npm({ remote: false }),
      name: "IBM Plex Mono",
      cssVariable: "--font-ibm-plex-mono",
      weights: [400, 500, 600],
      styles: ["normal"],
      subsets: ["latin"],
      formats: ["woff2"],
      fallbacks: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      options: {
        package: "@fontsource/ibm-plex-mono",
      },
    },
  ],
  markdown: {
    syntaxHighlight: {
      type: "shiki",
      excludeLangs: ["math"],
    },
    shikiConfig: {
      theme: "css-variables",
      wrap: false,
    },
    processor: satteri({
      features: {
        math: true,
      },
      hastPlugins: [katexHastPlugin, tableScrollWrapperPlugin],
    }),
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      assetsInlineLimit: 0,
    },
  },
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "base-uri 'self'",
        "object-src 'none'",
        "form-action 'self'",
        "img-src 'self' data:",
        "media-src 'self'",
        "font-src 'self'",
      ],
      scriptDirective: {
        resources: ["'self'", "'wasm-unsafe-eval'"],
      },
      styleDirective: {
        resources: [{ resource: "'unsafe-inline'", kind: "attribute" }],
      },
    },
  },
});

// @ts-check
import { satteri } from "@astrojs/markdown-satteri";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, fontProviders } from "astro/config";
import katex from "katex";
import { htmlToHast } from "satteri";

/** @type {import("satteri").HastPluginDefinition} */
const katexHastPlugin = {
  name: "satteri-katex",
  element: {
    filter: ["pre", "code"],
    visit(node, ctx) {
      if (node.tagName === "pre") {
        const codeChild = node.children.find(
          (child) => child.type === "element" && child.tagName === "code",
        );
        if (
          codeChild &&
          codeChild.type === "element" &&
          Array.isArray(codeChild.properties?.className) &&
          codeChild.properties.className.includes("math-display")
        ) {
          const html = katex.renderToString(ctx.textContent(codeChild), {
            displayMode: true,
            throwOnError: false,
          });
          const tree = htmlToHast(html, { fragment: true });
          if ("children" in tree) {
            for (const child of tree.children) {
              if (
                child.type === "element" &&
                Array.isArray(child.properties?.className) &&
                child.properties.className.includes("katex-display")
              ) {
                child.properties.tabIndex = 0;
                child.properties.role = "region";
                child.properties.ariaLabel = "Scrollable equation";
              }
            }
            ctx.replaceNode(node, tree.children);
          }
        }
        return;
      }

      if (
        node.tagName === "code" &&
        Array.isArray(node.properties?.className) &&
        node.properties.className.includes("math-inline")
      ) {
        const html = katex.renderToString(ctx.textContent(node), {
          displayMode: false,
          throwOnError: false,
        });
        const tree = htmlToHast(html, { fragment: true });
        if ("children" in tree) {
          ctx.replaceNode(node, tree.children);
        }
      }
    },
  },
};

/** @type {import("satteri").HastPluginDefinition} */
const tableScrollWrapperPlugin = {
  name: "table-scroll-wrapper",
  element: {
    filter: ["table"],
    visit(node, ctx) {
      ctx.wrapNode(node, {
        type: "element",
        tagName: "div",
        properties: {
          className: ["table-scroll"],
          tabIndex: 0,
          role: "region",
          ariaLabel: "Scrollable table",
        },
        children: [],
      });
    },
  },
};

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
        "font-src 'self'",
      ],
      scriptDirective: {
        resources: ["'self'", "'wasm-unsafe-eval'", { resource: "'self'", kind: "element" }],
      },
      styleDirective: {
        resources: [{ resource: "'unsafe-inline'", kind: "attribute" }],
      },
    },
  },
});

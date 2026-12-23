// @ts-check
import katex from "katex";
import { htmlToHast } from "satteri";

/** @type {import("satteri").HastPluginDefinition} */
export const katexHastPlugin = {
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
            output: "mathml",
            throwOnError: false,
          });
          const tree = htmlToHast(html, { fragment: true });
          if ("children" in tree) {
            /** @type {Extract<import("satteri").HastContent, { type: "element" }>["children"]} */
            const children = [];
            for (const child of tree.children) {
              if (child.type === "element" || child.type === "text" || child.type === "comment") {
                children.push(child);
              }
            }
            ctx.replaceNode(node, [
              {
                type: "element",
                tagName: "div",
                properties: {
                  className: ["katex-display"],
                  tabIndex: 0,
                  role: "region",
                  ariaLabel: "Scrollable equation",
                },
                children,
              },
            ]);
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
          output: "mathml",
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
export const tableScrollWrapperPlugin = {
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

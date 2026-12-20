import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const ROUTES = [
  "/",
  "/about",
  "/projects/stm32-env-monitor",
  "/projects/robot-car",
  "/projects/debian-home-server",
  "/labs/stm32-env-monitor",
] as const;

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;

const THEMES = ["light", "dark"] as const;

interface CspViolationRecord {
  violatedDirective: string;
  effectiveDirective: string;
  blockedURI: string;
}

declare global {
  interface Window {
    __cspViolations?: CspViolationRecord[];
  }
}

for (const route of ROUTES) {
  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      test(`${route} [${viewport.name} ${viewport.width}x${viewport.height}, ${theme}]`, async ({
        page,
      }) => {
        const consoleErrors: string[] = [];
        const consoleCspMessages: string[] = [];
        const pageErrors: string[] = [];

        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.emulateMedia({ colorScheme: theme });

        await page.addInitScript(() => {
          window.__cspViolations = [];
          document.addEventListener("securitypolicyviolation", (event) => {
            window.__cspViolations?.push({
              violatedDirective: event.violatedDirective,
              effectiveDirective: event.effectiveDirective,
              blockedURI: event.blockedURI,
            });
          });
        });

        page.on("console", (msg) => {
          const text = msg.text();
          if (msg.type() === "error") {
            consoleErrors.push(text);
          }
          if (/content security policy|\bcsp\b/i.test(text)) {
            consoleCspMessages.push(`[${msg.type()}] ${text}`);
          }
        });

        page.on("pageerror", (error) => {
          pageErrors.push(error.message);
        });

        const response = await page.goto(route, { waitUntil: "networkidle" });
        expect(response, `Expected HTTP response for ${route}`).not.toBeNull();
        expect(response?.status(), `Expected HTTP 200 for ${route}`).toBe(200);

        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

        // Wait a frame so theme observers, canvases, and WASM initialization settle.
        await page.waitForTimeout(250);

        const domCspViolations = await page.evaluate(() => window.__cspViolations ?? []);

        expect(consoleErrors, `Unexpected console.error on ${route}`).toEqual([]);
        expect(pageErrors, `Unexpected pageerror on ${route}`).toEqual([]);
        expect(consoleCspMessages, `Unexpected CSP console messages on ${route}`).toEqual([]);
        expect(domCspViolations, `Unexpected DOM CSP violations on ${route}`).toEqual([]);

        const axeResults = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .disableRules([
            // TODO(Slice 3C): re-enable once OKLCH contrast tokens are updated
            "color-contrast",
            // TODO(Slice 3C): re-enable once ThemeToggle/NiriStrip accessible names match visible labels
            "label-content-name-mismatch",
            // TODO(Slice 3C): re-enable once .katex-display scrollable equations receive tabindex="0"
            "scrollable-region-focusable",
          ])
          .analyze();

        expect(
          axeResults.violations,
          `Axe violations on ${route} (${viewport.name}, ${theme}):\n${JSON.stringify(
            axeResults.violations.map((v) => ({
              id: v.id,
              impact: v.impact,
              nodes: v.nodes.length,
              help: v.help,
            })),
            null,
            2,
          )}`,
        ).toEqual([]);
      });
    }
  }
}

test("serves public CV PDF cleanly", async ({ request }) => {
  const response = await request.get("/omar-hamdan-cv.pdf");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"] ?? "").toMatch(/application\/pdf/i);
  const body = await response.body();
  expect(body.subarray(0, 5).toString("ascii")).toBe("%PDF-");
});

const PUBLIC_EMAIL_HREF = "mailto:omarmaherh@tutamail.com";

test("hides /notes from primary navigation, renders contact email, and keeps GPA and phone off /about", async ({
  page,
}) => {
  for (const route of ["/", "/about"] as const) {
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(route, { waitUntil: "networkidle" });

      await expect(page.locator('header nav a[href="/notes"]')).toHaveCount(0);
      await expect(page.locator('header nav a[href="/about"]')).toHaveCount(1);
      await expect(page.locator('header nav a[href="/omar-hamdan-cv.pdf"]')).toHaveCount(1);

      const footerEmail = page.locator(`footer a[href="${PUBLIC_EMAIL_HREF}"]`);
      await expect(footerEmail).toHaveCount(1);
      await expect(footerEmail).not.toHaveAttribute("target", "_blank");

      if (route === "/about") {
        const mainEmail = page.locator(`main a[href="${PUBLIC_EMAIL_HREF}"]`);
        await expect(mainEmail).toHaveCount(1);
        await expect(mainEmail).not.toHaveAttribute("target", "_blank");
      }

      const bodyText = (await page.locator("body").textContent()) ?? "";
      expect(bodyText, `Unexpected phone number on ${route}`).not.toContain("+971");

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(
        overflow,
        `Horizontal overflow on ${route} at ${viewport.width}x${viewport.height}`,
      ).toBe(false);
    }
  }

  await page.goto("/about", { waitUntil: "networkidle" });
  const aboutText = (await page.locator("body").textContent()) ?? "";
  expect(aboutText).not.toContain("3.28");
});

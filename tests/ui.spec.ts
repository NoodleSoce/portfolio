import AxeBuilder from "@axe-core/playwright";
import { type ConsoleMessage, expect, test } from "@playwright/test";

const ROUTES = [
  "/",
  "/about",
  "/projects",
  "/projects/stm32-env-monitor",
  "/projects/robot-car",
  "/projects/debian-home-server",
  "/labs",
  "/labs/stm32-env-monitor",
  "/labs/robot-car-sim",
  "/404",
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

        // Wait deterministically for fonts, interactive benches, and one paint frame to settle.
        if ((await page.locator("[data-stm32-bench]").count()) > 0) {
          await expect(page.locator("[data-stm32-bench] [data-bench-status]")).toHaveAttribute(
            "data-state",
            "ready",
          );
        }
        if ((await page.locator("[data-robot-car-bench]").count()) > 0) {
          await expect(page.locator("[data-robot-car-bench]")).toHaveAttribute(
            "data-sim-state",
            "ready",
          );
        }
        if ((await page.locator("[data-business-card]").count()) > 0) {
          await expect(page.locator("[data-business-card]")).toHaveAttribute(
            "data-card-state",
            "ready",
          );
        }
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => resolve());
          });
        });

        const domCspViolations = await page.evaluate(() => window.__cspViolations ?? []);

        expect(consoleErrors, `Unexpected console.error on ${route}`).toEqual([]);
        expect(pageErrors, `Unexpected pageerror on ${route}`).toEqual([]);
        expect(consoleCspMessages, `Unexpected CSP console messages on ${route}`).toEqual([]);
        expect(domCspViolations, `Unexpected DOM CSP violations on ${route}`).toEqual([]);

        const axeResults = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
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

test("ThemeToggle persists theme in localStorage across reloads with zero console or CSP errors", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const consoleCspMessages: string[] = [];
  const pageErrors: string[] = [];

  await page.emulateMedia({ colorScheme: "light" });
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

  await page.goto("/", { waitUntil: "networkidle" });
  const toggle = page.locator("[data-theme-toggle]");
  const label = toggle.locator("[data-theme-label]");

  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(label).toHaveText("PAPER");

  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(label).toHaveText("CARBON");
  expect(await page.evaluate(() => localStorage.getItem("drafting-bench-theme"))).toBe("dark");

  await page.reload({ waitUntil: "networkidle" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(label).toHaveText("CARBON");

  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(label).toHaveText("PAPER");
  expect(await page.evaluate(() => localStorage.getItem("drafting-bench-theme"))).toBe("light");

  await page.reload({ waitUntil: "networkidle" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(label).toHaveText("PAPER");

  const domCspViolations = await page.evaluate(() => window.__cspViolations ?? []);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(consoleCspMessages).toEqual([]);
  expect(domCspViolations).toEqual([]);
});

test("primary chrome controls meet 44px touch targets and STM32 bench honors reduced motion", async ({
  page,
}) => {
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/labs/stm32-env-monitor", { waitUntil: "networkidle" });

    const navTargets = await page.evaluate(() => {
      const items = Array.from(document.querySelectorAll("header a, header button"));
      return items.map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          text: (el.textContent ?? "").trim().replace(/\s+/g, " "),
          width: rect.width,
          height: rect.height,
        };
      });
    });
    for (const target of navTargets) {
      expect(
        target.width,
        `Header target "${target.text}" width < 44px at ${viewport.width}x${viewport.height}`,
      ).toBeGreaterThanOrEqual(44);
      expect(
        target.height,
        `Header target "${target.text}" height < 44px at ${viewport.width}x${viewport.height}`,
      ).toBeGreaterThanOrEqual(44);
    }

    const bench = page.locator("[data-stm32-bench]");
    await expect(bench).toHaveAttribute("data-reduced-motion", "true");
    await expect(bench.locator("[data-bench-status]")).toHaveAttribute("data-state", "ready");
    await expect(bench.locator("[data-phase-badge]")).toHaveAttribute("data-phase", "active");
    await expect(bench.locator("[data-lcd-screen]")).toHaveAttribute("data-row0", /Temp:/);

    // Updating a slider deterministically updates the LCD under reduced motion without rAF churn.
    const tempSlider = bench.locator('[data-sensor="temp"]');
    await tempSlider.fill("40");
    await expect(bench.locator("[data-lcd-screen]")).toHaveAttribute("data-row0", "Temp: 39.99 C");
    await expect(bench.locator("[data-lcd-screen]")).toHaveAttribute("data-row1", "High");

    // Replaying startup sweep settles immediately to active under reduced motion.
    await bench.locator('[data-preset="startup-sweep"]').click();
    await expect(bench.locator("[data-phase-badge]")).toHaveAttribute("data-phase", "active");

    // Switching polling modes settles cleanly to the selected mode's full period with no stale HUD state.
    await bench.locator('[data-irq-mode="1"]').click();
    await expect(bench.locator('[data-irq-mode="1"]')).toHaveAttribute("aria-pressed", "true");
    await expect(bench.locator("[data-mode-badge]")).toHaveText("16ms POLL · SIM TIMER");
    await expect(bench.locator("[data-delay-text]")).toHaveText(
      "16 ms poll (sim timer) · 016 / 16 ms",
    );

    await bench.locator('[data-irq-mode="0"]').click();
    await expect(bench.locator('[data-irq-mode="0"]')).toHaveAttribute("aria-pressed", "true");
    await expect(bench.locator("[data-mode-badge]")).toHaveText("DELAY(500) · 500ms");
    await expect(bench.locator("[data-delay-text]")).toHaveText("Delay(500) · 500 / 500 ms");
  }
});

test("serves public CV PDF cleanly", async ({ request }) => {
  const response = await request.get("/omar-hamdan-cv.pdf");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"] ?? "").toMatch(/application\/pdf/i);
  const body = await response.body();
  expect(body.subarray(0, 5).toString("ascii")).toBe("%PDF-");
});

test("serves SEO assets, canonical/OG metadata, and local IBM Plex fonts without external requests", async ({
  page,
  request,
}) => {
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain(
    "Sitemap: https://portfolio.omarmaherh.workers.dev/sitemap-index.xml",
  );

  const sitemapIndex = await request.get("/sitemap-index.xml");
  expect(sitemapIndex.status()).toBe(200);
  expect(await sitemapIndex.text()).toContain("sitemap-0.xml");

  const sitemap0 = await request.get("/sitemap-0.xml");
  expect(sitemap0.status()).toBe(200);
  const sitemapXml = await sitemap0.text();
  expect(sitemapXml).toContain("https://portfolio.omarmaherh.workers.dev/");
  expect(sitemapXml).not.toContain("/404");
  expect(sitemapXml).not.toContain("/notes");

  const ogImage = await request.get("/og-image.png");
  expect(ogImage.status()).toBe(200);
  expect(ogImage.headers()["content-type"] ?? "").toMatch(/image\/png/i);
  const ogBytes = await ogImage.body();
  expect(ogBytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");

  const externalRequests: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (!url.startsWith("http://127.0.0.1:4322") && !url.startsWith("data:")) {
      externalRequests.push(url);
    }
  });

  await page.goto("/", { waitUntil: "networkidle" });
  expect(externalRequests).toEqual([]);

  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://portfolio.omarmaherh.workers.dev/",
  );
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    "content",
    "https://portfolio.omarmaherh.workers.dev/",
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    "https://portfolio.omarmaherh.workers.dev/og-image.png",
  );
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    "content",
    "summary_large_image",
  );

  const loadedFamilies = await page.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(
      new Set(
        Array.from(document.fonts)
          .filter((font) => font.status === "loaded")
          .map((font) => font.family.replace(/^["']|["']$/g, "")),
      ),
    );
  });
  expect(loadedFamilies.some((f) => /^IBM Plex Sans(?:-|$)/.test(f))).toBe(true);
  expect(loadedFamilies.some((f) => /^IBM Plex Mono(?:-|$)/.test(f))).toBe(true);
  expect(loadedFamilies.some((f) => /geist/i.test(f))).toBe(false);

  await page.goto("/404", { waitUntil: "networkidle" });
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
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

test("homepage renders focused STM32 hero bench and 3-project shelf without retired widgets", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });

  await expect(page.locator("[data-niri-strip]")).toHaveCount(0);
  await expect(page.locator("[data-live-bench]")).toHaveCount(0);

  const bench = page.locator("[data-stm32-bench]");
  await expect(bench).toHaveCount(1);
  await expect(bench.locator("[data-bench-status]")).toHaveAttribute("data-state", "ready");
  await expect(bench.locator("[data-sel-pick]")).toHaveCount(0);
  await expect(bench.locator("[data-preset]")).toHaveCount(4);

  const inspector = bench.locator("[data-inspector-details]");
  await expect(inspector).toHaveJSProperty("open", false);
  await inspector.locator("summary").click();
  await expect(inspector).toHaveJSProperty("open", true);

  await bench.locator('[data-preset="rh-30-edge"]').click();
  await expect(bench.locator("[data-lcd-screen]")).toHaveAttribute("data-row1", /Low/);

  for (const href of [
    "/projects/stm32-env-monitor",
    "/projects/debian-home-server",
    "/projects/robot-car",
  ] as const) {
    await expect(
      page.locator(`section[aria-labelledby="selected-work-heading"] a[href="${href}"]`),
    ).toHaveCount(1);
  }
});

test("labs STM32 bench keeps full presets, quick-pick selector, and expanded inspector", async ({
  page,
}) => {
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/labs/stm32-env-monitor", { waitUntil: "networkidle" });

    const bench = page.locator("[data-stm32-bench]");
    await expect(bench).toHaveCount(1);
    await expect(bench.locator("[data-bench-status]")).toHaveAttribute("data-state", "ready");
    await expect(bench.locator("[data-preset]")).toHaveCount(6);
    await expect(bench.locator("[data-sel-pick]")).toHaveCount(4);
    await expect(bench.locator("[data-inspector-details]")).toHaveJSProperty("open", true);

    await bench.locator('[data-preset="rh-30-edge"]').click();
    await expect(bench.locator("[data-lcd-screen]")).toHaveAttribute("data-row1", /Low/);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(
      overflow,
      `Horizontal overflow on /labs/stm32-env-monitor at ${viewport.width}x${viewport.height}`,
    ).toBe(false);
  }
});

test("robot car simulator lab mounts canvas, controls respond, reduced-motion renders static result, and has zero overflow", async ({
  page,
}) => {
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/labs/robot-car-sim", { waitUntil: "networkidle" });

    const bench = page.locator("[data-robot-car-bench]");
    await expect(bench).toHaveCount(1);
    await expect(bench).toHaveAttribute("data-sim-state", "ready");
    await expect(bench).toHaveAttribute("data-reduced-motion", "true");
    await expect(bench).toHaveAttribute("data-ol-status", "crashed");
    await expect(bench).toHaveAttribute("data-cl-status", "finished");

    const canvasBox = await bench.locator("[data-sim-canvas]").boundingBox();
    expect(canvasBox).not.toBeNull();
    expect(canvasBox?.width ?? 0).toBeGreaterThan(250);
    expect(canvasBox?.height ?? 0).toBeGreaterThan(180);

    // Step +0.1 s resets from completed state and advances cleanly by 0.10 s
    await bench.locator('[data-action="step"]').click();
    await expect(bench.locator('[data-hud="cl-t"]')).toHaveText("0.10 s");

    // Switching mass to 575 g re-runs deterministically in reduced-motion
    await bench.locator('[data-control-mass="575"]').click();
    await expect(bench.locator('[data-control-mass="575"]')).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(bench).toHaveAttribute("data-ol-status", "crashed");
    await expect(bench).toHaveAttribute("data-cl-status", "finished");

    // IR edge toggle flips cleanly
    const irBtn = bench.locator("[data-control-ir]");
    await irBtn.click();
    await expect(irBtn).toHaveAttribute("aria-pressed", "false");
    await expect(bench).toHaveAttribute("data-cl-status", "finished");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(
      overflow,
      `Horizontal overflow on /labs/robot-car-sim at ${viewport.width}x${viewport.height}`,
    ).toBe(false);
  }

  // Normal motion mode: toggling mass or IR edge automatically restarts the run
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/labs/robot-car-sim", { waitUntil: "networkidle" });

  const bench = page.locator("[data-robot-car-bench]");
  await bench.locator('[data-action="pause"]').click();
  await expect(bench.locator("[data-sim-status]")).toHaveText("PAUSED");

  await bench.locator('[data-control-mass="575"]').click();
  await expect(bench.locator('[data-control-mass="575"]')).toHaveAttribute("aria-pressed", "true");
  await expect(bench.locator("[data-sim-status]")).toHaveText("RUNNING");

  await bench.locator('[data-action="pause"]').click();
  await expect(bench.locator("[data-sim-status]")).toHaveText("PAUSED");

  await bench.locator("[data-control-ir]").click();
  await expect(bench.locator("[data-control-ir]")).toHaveAttribute("aria-pressed", "false");
  await expect(bench.locator("[data-sim-status]")).toHaveText("RUNNING");
});

test("project page /projects/robot-car embeds RobotCarBench cleanly across viewports and themes", async ({
  page,
}) => {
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

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      const consoleErrors: string[] = [];
      const consoleCspMessages: string[] = [];
      const pageErrors: string[] = [];

      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });

      const onConsole = (msg: ConsoleMessage) => {
        const text = msg.text();
        if (msg.type() === "error") consoleErrors.push(text);
        if (/content security policy|\bcsp\b/i.test(text)) {
          consoleCspMessages.push(`[${msg.type()}] ${text}`);
        }
      };
      const onPageError = (error: Error) => {
        pageErrors.push(error.message);
      };
      page.on("console", onConsole);
      page.on("pageerror", onPageError);

      try {
        await page.goto("/projects/robot-car", { waitUntil: "networkidle" });
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

        const bench = page.locator("[data-robot-car-bench]");
        await expect(bench).toHaveCount(1);
        await expect(bench).toHaveAttribute("data-sim-state", "ready");
        await expect(bench).toHaveAttribute("data-reduced-motion", "true");
        await expect(bench).toHaveAttribute("data-ol-status", "crashed");
        await expect(bench).toHaveAttribute("data-cl-status", "finished");
        await expect(bench.locator("#proj-robot-car-mu")).toHaveCount(1);
        await expect(bench.locator("h4")).toHaveCount(2);

        const canvasBox = await bench.locator("[data-sim-canvas]").boundingBox();
        expect(canvasBox).not.toBeNull();
        expect(canvasBox?.width ?? 0).toBeGreaterThan(250);
        expect(canvasBox?.height ?? 0).toBeGreaterThan(180);

        await bench.locator('[data-action="step"]').click();
        await expect(bench.locator('[data-hud="cl-t"]')).toHaveText("0.10 s");

        await expect(page.locator('article a[href="/labs/robot-car-sim"]')).toHaveCount(1);

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(
          overflow,
          `Horizontal overflow on /projects/robot-car at ${viewport.width}x${viewport.height} (${theme})`,
        ).toBe(false);

        const domCspViolations = await page.evaluate(() => window.__cspViolations ?? []);
        expect(consoleErrors, "Unexpected console.error on /projects/robot-car").toEqual([]);
        expect(pageErrors, "Unexpected pageerror on /projects/robot-car").toEqual([]);
        expect(
          consoleCspMessages,
          "Unexpected CSP console messages on /projects/robot-car",
        ).toEqual([]);
        expect(domCspViolations, "Unexpected DOM CSP violations on /projects/robot-car").toEqual(
          [],
        );
      } finally {
        page.off("console", onConsole);
        page.off("pageerror", onPageError);
      }
    }
  }
});

test("homepage 3D business card supports top-right flip, drag-to-flip physics, keyboard flip, inert focus isolation, Copy Email, idle tilt, and reduced motion", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const consoleCspMessages: string[] = [];
  const pageErrors: string[] = [];

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__cspViolations?.push({
        violatedDirective: event.violatedDirective,
        effectiveDirective: event.effectiveDirective,
        blockedURI: event.blockedURI,
      });
    });

    (window as Window & { __copiedText?: string }).__copiedText = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          (window as Window & { __copiedText?: string }).__copiedText = value;
        },
      },
    });
  });

  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error") consoleErrors.push(text);
    if (/content security policy|\bcsp\b/i.test(text)) {
      consoleCspMessages.push(`[${msg.type()}] ${text}`);
    }
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  await page.goto("/", { waitUntil: "networkidle" });

  await expect(page.locator('section[aria-labelledby="on-this-site-heading"]')).toHaveCount(0);
  await expect(page.locator('section[aria-labelledby="engineering-card-heading"]')).toHaveCount(1);

  const card = page.locator("[data-business-card]");
  const stage = card.locator("[data-card-stage]");
  const rotator = card.locator("[data-card-rotator]");
  const frontFace = card.locator('[data-card-face="front"]');
  const backFace = card.locator('[data-card-face="back"]');
  const flipBtn = card.locator("[data-card-flip]");
  const copyBtn = card.locator("[data-copy-email]");
  const copyStatus = card.locator("[data-copy-status]");

  await expect(card).toHaveAttribute("data-card-state", "ready");
  await expect(card).toHaveAttribute("data-card-settled", "true");
  await expect(card).toHaveAttribute("data-flipped", "false");
  await expect(card).toHaveAttribute("data-dragging", "false");
  await expect(card).toHaveAttribute("data-reduced-motion", "false");
  await expect(flipBtn).toHaveAttribute("aria-pressed", "false");
  await expect(frontFace).toHaveJSProperty("inert", false);
  await expect(backFace).toHaveJSProperty("inert", true);
  await expect(backFace).toHaveAttribute("aria-hidden", "true");

  // Bottom control bar is gone; Flip button is positioned in the top-right header above the 3D stage
  await expect(card.locator("[data-card-side-label]")).toHaveCount(0);
  await expect(card.locator(".bc-edge")).toHaveCount(4);
  const [flipBox, stageBoxForLayout, headingBox] = await Promise.all([
    flipBtn.boundingBox(),
    stage.boundingBox(),
    page.locator("#engineering-card-heading").boundingBox(),
  ]);
  expect(flipBox).not.toBeNull();
  expect(stageBoxForLayout).not.toBeNull();
  expect(headingBox).not.toBeNull();
  if (flipBox && stageBoxForLayout && headingBox) {
    expect(flipBox.y + flipBox.height).toBeLessThanOrEqual(stageBoxForLayout.y + 1);
    expect(flipBox.x).toBeGreaterThan(headingBox.x + headingBox.width);
    expect(stageBoxForLayout.width).toBeGreaterThanOrEqual(900);
  }

  // Zero blank mid-flip: both faces stay visibility: visible in 3D mode (hardware backface-visibility handles swap)
  const faceVisibility = await card.evaluate((el) => {
    const front = el.querySelector('[data-card-face="front"]');
    const back = el.querySelector('[data-card-face="back"]');
    return {
      frontVis: front ? getComputedStyle(front).visibility : "",
      backVis: back ? getComputedStyle(back).visibility : "",
    };
  });
  expect(faceVisibility).toEqual({ frontVis: "visible", backVis: "visible" });

  // Privacy & truth checks on card copy, including register-level C firmware wording
  const cardText = (await card.textContent()) ?? "";
  expect(cardText).not.toContain("+971");
  expect(cardText).not.toContain("3.28");
  expect(cardText).toContain("register-level C firmware");
  expect(cardText).not.toContain("deterministic C firmware");

  // Verify front links and >= 44px touch targets
  const frontEmailLink = frontFace.locator(`a[href="${PUBLIC_EMAIL_HREF}"]`);
  await expect(frontEmailLink).toHaveCount(1);
  await expect(frontEmailLink).not.toHaveAttribute("target", "_blank");
  await expect(frontFace.locator('a[href="https://github.com/NoodleSoce"]')).toHaveCount(1);
  await expect(frontFace.locator('a[href="/omar-hamdan-cv.pdf"]')).toHaveCount(1);
  await expect(frontFace.locator('a[href="/about"]')).toHaveCount(1);

  const frontTargets = await card.evaluate((el) =>
    Array.from(
      el.querySelectorAll(
        '[data-card-face="front"] a, [data-card-face="front"] button, [data-card-flip]',
      ),
    ).map((node) => {
      const rect = node.getBoundingClientRect();
      return {
        text: (node.textContent ?? "").trim().replace(/\s+/g, " "),
        width: rect.width,
        height: rect.height,
      };
    }),
  );
  for (const target of frontTargets) {
    expect(target.width, `Front target "${target.text}" width < 44px`).toBeGreaterThanOrEqual(44);
    expect(target.height, `Front target "${target.text}" height < 44px`).toBeGreaterThanOrEqual(44);
  }

  // Copy Email works without flipping the card and updates polite aria-live status
  await copyBtn.click();
  await expect(card).toHaveAttribute("data-flipped", "false");
  await expect(copyBtn.locator("[data-copy-label]")).toHaveText("Copied");
  await expect(copyStatus).toHaveAttribute("aria-live", "polite");
  await expect(copyStatus).toContainText("Copied");
  await expect(copyStatus).toContainText("omarmaherh@tutamail.com");
  expect(
    await page.evaluate(() => (window as Window & { __copiedText?: string }).__copiedText),
  ).toBe("omarmaherh@tutamail.com");

  // Idle hover tilt stays within +-5deg and settles smoothly back to 0deg on pointerleave
  await stage.scrollIntoViewIfNeeded();
  const stageBox = await stage.boundingBox();
  expect(stageBox).not.toBeNull();
  if (stageBox) {
    await page.mouse.move(stageBox.x + stageBox.width * 0.85, stageBox.y + stageBox.height * 0.2);
    await expect(card).toHaveAttribute("data-pointer-active", "true");
    await expect(card).toHaveAttribute("data-card-settled", "true");
    const activeTilt = await rotator.evaluate((el) => ({
      rx: Number.parseFloat(el.style.getPropertyValue("--card-rx")),
      ry: Number.parseFloat(el.style.getPropertyValue("--card-ry")),
    }));
    expect(Math.abs(activeTilt.rx)).toBeGreaterThan(0.5);
    expect(Math.abs(activeTilt.rx)).toBeLessThanOrEqual(5.1);
    expect(Math.abs(activeTilt.ry)).toBeGreaterThan(0.5);
    expect(Math.abs(activeTilt.ry)).toBeLessThanOrEqual(5.1);

    await page.mouse.move(2, 2);
    await expect(card).toHaveAttribute("data-pointer-active", "false");
    await expect(card).toHaveAttribute("data-card-settled", "true");
    const resetTilt = await rotator.evaluate((el) => ({
      rx: Number.parseFloat(el.style.getPropertyValue("--card-rx")),
      ry: Number.parseFloat(el.style.getPropertyValue("--card-ry")),
    }));
    expect(resetTilt).toEqual({ rx: 0, ry: 0 });
  }

  // Pointer drag across non-interactive card surface flips cleanly to back face and swaps inert
  const dragBox = await stage.boundingBox();
  expect(dragBox).not.toBeNull();
  if (dragBox) {
    const startX = dragBox.x + dragBox.width * 0.25;
    const endX = dragBox.x + dragBox.width * 0.72;
    const midY = dragBox.y + dragBox.height * 0.35;

    await page.mouse.move(startX, midY);
    await page.mouse.down();
    await page.mouse.move(endX, midY, { steps: 12 });
    await expect(card).toHaveAttribute("data-dragging", "true");
    await page.mouse.up();

    await expect(card).toHaveAttribute("data-dragging", "false");
    await expect(card).toHaveAttribute("data-flipped", "true");
    await expect(card).toHaveAttribute("data-card-settled", "true");
    await expect(flipBtn).toHaveAttribute("aria-pressed", "true");
    await expect(frontFace).toHaveJSProperty("inert", true);
    await expect(frontFace).toHaveAttribute("aria-hidden", "true");
    await expect(backFace).toHaveJSProperty("inert", false);
    await expect(backFace).toBeVisible();
    await expect(backFace.locator('a[href="/projects"]')).toHaveCount(1);
    await expect(backFace.locator('a[href="/labs"]')).toHaveCount(1);
    await expect(backFace.locator('a[href="/omar-hamdan-cv.pdf"]')).toHaveCount(1);

    // Dragging back to front restores front face cleanly and interactive Copy Email still works
    await page.mouse.move(endX, midY);
    await page.mouse.down();
    await page.mouse.move(startX, midY, { steps: 12 });
    await expect(card).toHaveAttribute("data-dragging", "true");
    await page.mouse.up();

    await expect(card).toHaveAttribute("data-dragging", "false");
    await expect(card).toHaveAttribute("data-flipped", "false");
    await expect(card).toHaveAttribute("data-card-settled", "true");
    await expect(frontFace).toHaveJSProperty("inert", false);
    await expect(backFace).toHaveJSProperty("inert", true);

    await copyBtn.click();
    await expect(card).toHaveAttribute("data-flipped", "false");
    await expect(copyBtn.locator("[data-copy-label]")).toHaveText("Copied");

    // Pressing on an interactive link inside the card never starts a 3D drag
    const aboutLink = frontFace.locator('a[href="/about"]');
    const aboutBox = await aboutLink.boundingBox();
    expect(aboutBox).not.toBeNull();
    if (aboutBox) {
      await page.mouse.move(aboutBox.x + 12, aboutBox.y + 12);
      await page.mouse.down();
      await page.mouse.move(aboutBox.x + 80, aboutBox.y + 12, { steps: 4 });
      await expect(card).toHaveAttribute("data-dragging", "false");
      await page.mouse.up();
      await expect(card).toHaveAttribute("data-flipped", "false");
    }
  }

  // Click Flip Card button -> back face becomes active, front face becomes inert
  await flipBtn.click();
  await expect(card).toHaveAttribute("data-flipped", "true");
  await expect(card).toHaveAttribute("data-card-settled", "true");
  await expect(flipBtn).toHaveAttribute("aria-pressed", "true");
  await expect(frontFace).toHaveJSProperty("inert", true);
  await expect(frontFace).toHaveAttribute("aria-hidden", "true");
  await expect(backFace).toHaveJSProperty("inert", false);

  // Hidden-face focus isolation: Tabbing through the flipped card never lands inside inert front face
  const firstBackLink = backFace.locator("a").first();
  await firstBackLink.focus();
  for (let i = 0; i < 6; i++) {
    const insideHiddenFront = await page.evaluate(() => {
      const front = document.querySelector('[data-card-face="front"]');
      return front ? front.contains(document.activeElement) : false;
    });
    expect(insideHiddenFront).toBe(false);
    await page.keyboard.press("Tab");
  }

  // Keyboard flip with Enter and Space on the top-right Flip Card button
  await flipBtn.focus();
  await page.keyboard.press("Enter");
  await expect(card).toHaveAttribute("data-flipped", "false");
  await expect(card).toHaveAttribute("data-card-settled", "true");
  await expect(flipBtn).toHaveAttribute("aria-pressed", "false");
  await expect(frontFace).toHaveJSProperty("inert", false);
  await expect(backFace).toHaveJSProperty("inert", true);
  await expect(flipBtn).toBeFocused();

  // Tabbing through the front face never lands inside inert back face
  await frontEmailLink.focus();
  for (let i = 0; i < 8; i++) {
    const insideHiddenBack = await page.evaluate(() => {
      const back = document.querySelector('[data-card-face="back"]');
      return back ? back.contains(document.activeElement) : false;
    });
    expect(insideHiddenBack).toBe(false);
    await page.keyboard.press("Tab");
  }

  await flipBtn.focus();
  await page.keyboard.press("Space");
  await expect(card).toHaveAttribute("data-flipped", "true");
  await expect(card).toHaveAttribute("data-card-settled", "true");
  await expect(flipBtn).toHaveAttribute("aria-pressed", "true");

  // Short click on non-interactive back surface flips back to front
  await backFace.locator("h3").click();
  await expect(card).toHaveAttribute("data-flipped", "false");
  await expect(card).toHaveAttribute("data-card-settled", "true");

  // Reduced motion disables hover tilt, drag rotation, and performs instant clean swap
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(card).toHaveAttribute("data-reduced-motion", "true");
  await expect(card).toHaveAttribute("data-card-settled", "true");
  const reducedBox = await stage.boundingBox();
  if (reducedBox) {
    await page.mouse.move(
      reducedBox.x + reducedBox.width * 0.8,
      reducedBox.y + reducedBox.height * 0.2,
    );
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );
    await expect(card).toHaveAttribute("data-pointer-active", "false");
    const tiltValues = await rotator.evaluate((el) => ({
      rx: el.style.getPropertyValue("--card-rx"),
      ry: el.style.getPropertyValue("--card-ry"),
    }));
    expect(tiltValues).toEqual({ rx: "0deg", ry: "0deg" });

    // Dragging under reduced motion does not activate 3D drag state
    await page.mouse.move(reducedBox.x + reducedBox.width * 0.25, reducedBox.y + 80);
    await page.mouse.down();
    await page.mouse.move(reducedBox.x + reducedBox.width * 0.75, reducedBox.y + 80, {
      steps: 6,
    });
    await expect(card).toHaveAttribute("data-dragging", "false");
    await page.mouse.up();
  }

  await flipBtn.click();
  await expect(card).toHaveAttribute("data-flipped", "true");
  await expect(card).toHaveAttribute("data-card-settled", "true");
  await expect(backFace).toBeVisible();

  const domCspViolations = await page.evaluate(() => window.__cspViolations ?? []);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(consoleCspMessages).toEqual([]);
  expect(domCspViolations).toEqual([]);
});

test("business card Copy Email degrades gracefully when Clipboard API is unavailable", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error("Clipboard blocked");
        },
      },
    });
  });

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  await page.goto("/", { waitUntil: "networkidle" });
  const card = page.locator("[data-business-card]");
  const copyBtn = card.locator("[data-copy-email]");
  const copyStatus = card.locator("[data-copy-status]");

  await expect(card).toHaveAttribute("data-card-state", "ready");
  await copyBtn.click();
  await expect(card).toHaveAttribute("data-flipped", "false");
  await expect(copyStatus).toContainText("omarmaherh@tutamail.com");
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("homepage 3D business card passes axe with zero violations and zero overflow on both faces in Light and Dark at 1440px and 390px", async ({
  page,
}) => {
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

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      const consoleErrors: string[] = [];
      const consoleCspMessages: string[] = [];
      const pageErrors: string[] = [];

      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });

      const onConsole = (msg: ConsoleMessage) => {
        const text = msg.text();
        if (msg.type() === "error") consoleErrors.push(text);
        if (/content security policy|\bcsp\b/i.test(text)) {
          consoleCspMessages.push(`[${msg.type()}] ${text}`);
        }
      };
      const onPageError = (error: Error) => {
        pageErrors.push(error.message);
      };
      page.on("console", onConsole);
      page.on("pageerror", onPageError);

      try {
        await page.goto("/", { waitUntil: "networkidle" });
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.locator("[data-stm32-bench] [data-bench-status]")).toHaveAttribute(
          "data-state",
          "ready",
        );

        const card = page.locator("[data-business-card]");
        const backFace = card.locator('[data-card-face="back"]');
        const flipBtn = card.locator("[data-card-flip]");
        await expect(card).toHaveAttribute("data-card-state", "ready");

        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        });

        // Front face overflow & axe check
        const frontOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(
          frontOverflow,
          `Horizontal overflow on front face at ${viewport.width}x${viewport.height} (${theme})`,
        ).toBe(false);

        const frontAxe = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect(
          frontAxe.violations,
          `Front face axe violations (${viewport.name}, ${theme}):\n${JSON.stringify(
            frontAxe.violations.map((v) => ({
              id: v.id,
              impact: v.impact,
              nodes: v.nodes.length,
              help: v.help,
            })),
            null,
            2,
          )}`,
        ).toEqual([]);

        // Flip to back face and wait deterministically for spring settle & paint frame
        await flipBtn.click();
        await expect(card).toHaveAttribute("data-flipped", "true");
        await expect(card).toHaveAttribute("data-card-settled", "true");
        await expect(backFace).toBeVisible();
        await page.evaluate(
          () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
        );

        // Verify back face honors Light mode (light paper cardstock) vs Dark mode (anodized carbon)
        const backLuma = await backFace.evaluate((el) => {
          const bg = getComputedStyle(el).backgroundColor;
          const canvas = document.createElement("canvas");
          canvas.width = 1;
          canvas.height = 1;
          const ctx = canvas.getContext("2d");
          if (!ctx) return null;
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, 1, 1);
          const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
          return { bg, avg: (r + g + b) / 3 };
        });
        expect(backLuma).not.toBeNull();
        if (backLuma) {
          if (theme === "light") {
            expect(
              backLuma.avg,
              `Expected light back surface in light theme, got ${backLuma.bg}`,
            ).toBeGreaterThan(200);
          } else {
            expect(
              backLuma.avg,
              `Expected dark back surface in dark theme, got ${backLuma.bg}`,
            ).toBeLessThan(60);
          }
        }

        // Back face overflow & axe check
        const backOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(
          backOverflow,
          `Horizontal overflow on back face at ${viewport.width}x${viewport.height} (${theme})`,
        ).toBe(false);

        const backAxe = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect(
          backAxe.violations,
          `Back face axe violations (${viewport.name}, ${theme}):\n${JSON.stringify(
            backAxe.violations.map((v) => ({
              id: v.id,
              impact: v.impact,
              nodes: v.nodes.length,
              help: v.help,
            })),
            null,
            2,
          )}`,
        ).toEqual([]);

        const domCspViolations = await page.evaluate(() => window.__cspViolations ?? []);
        expect(consoleErrors).toEqual([]);
        expect(pageErrors).toEqual([]);
        expect(consoleCspMessages).toEqual([]);
        expect(domCspViolations).toEqual([]);
      } finally {
        page.off("console", onConsole);
        page.off("pageerror", onPageError);
      }
    }
  }
});

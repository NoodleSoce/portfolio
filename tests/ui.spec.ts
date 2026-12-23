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
    __rafCallbackCount?: number;
    __shadowBlurWrites?: number;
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
        if ((await page.locator("[data-workbench-hero]").count()) > 0) {
          await expect(page.locator("[data-workbench-hero]")).toHaveAttribute(
            "data-wb-state",
            "ready",
          );
        }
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
        if ((await page.locator("[data-work-selector]").count()) > 0) {
          await expect(page.locator("[data-work-selector]")).toHaveAttribute(
            "data-ws-ready",
            "true",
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

        // Privacy guard: keep contact email strictly off all rendered website routes
        await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
        await expect(page.locator("[data-copy-email]")).toHaveCount(0);
        const pageHtml = await page.content();
        expect(pageHtml, `Unexpected tutamail reference on ${route}`).not.toMatch(/tutamail/i);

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

  await page.goto("/about", { waitUntil: "networkidle" });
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

  // Exactly 2 critical font preloads (IBM Plex Sans 400 normal + IBM Plex Mono 400 normal), zero italic preloads
  const fontAudit = await page.evaluate(() => {
    const preloads = Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel="preload"][as="font"]'),
    ).map((link) => link.getAttribute("href") ?? "");

    const fontFaces = Array.from(document.querySelectorAll("style")).flatMap((styleEl) => {
      const css = styleEl.textContent ?? "";
      const matches = css.match(/@font-face\{[^}]+\}/g) ?? [];
      return matches.map((rule) => {
        const familyMatch = rule.match(/font-family:"([^"]+)"/);
        const urlMatch = rule.match(/url\("([^"]+)"\)/);
        const weightMatch = rule.match(/font-weight:([^;}\s]+)/);
        const styleMatch = rule.match(/font-style:([^;}\s]+)/);
        return {
          family: familyMatch?.[1] ?? "",
          url: urlMatch?.[1] ?? "",
          weight: weightMatch?.[1] ?? "",
          style: styleMatch?.[1] ?? "",
        };
      });
    });

    const registeredItalic = Array.from(document.fonts).some(
      (font) =>
        /^IBM Plex Sans(?:-|$)/.test(font.family.replace(/^["']|["']$/g, "")) &&
        font.weight === "400" &&
        font.style === "italic",
    );

    return { preloads, fontFaces, registeredItalic };
  });

  expect(fontAudit.preloads).toHaveLength(2);
  for (const href of fontAudit.preloads) {
    expect(href).toMatch(/^\/_astro\/fonts\/[^/]+\.woff2$/);
  }

  const sans400Normal = fontAudit.fontFaces.find(
    (face) =>
      /^IBM Plex Sans(?:-|$)/.test(face.family) &&
      !face.family.includes("fallback:") &&
      face.weight === "400" &&
      face.style === "normal",
  );
  const mono400Normal = fontAudit.fontFaces.find(
    (face) =>
      /^IBM Plex Mono(?:-|$)/.test(face.family) &&
      !face.family.includes("fallback:") &&
      face.weight === "400" &&
      face.style === "normal",
  );
  const sans400Italic = fontAudit.fontFaces.find(
    (face) =>
      /^IBM Plex Sans(?:-|$)/.test(face.family) &&
      !face.family.includes("fallback:") &&
      face.weight === "400" &&
      face.style === "italic",
  );

  expect(sans400Normal?.url).toMatch(/^\/_astro\/fonts\/[^/]+\.woff2$/);
  expect(mono400Normal?.url).toMatch(/^\/_astro\/fonts\/[^/]+\.woff2$/);
  expect(sans400Italic?.url).toMatch(/^\/_astro\/fonts\/[^/]+\.woff2$/);
  expect(fontAudit.registeredItalic).toBe(true);
  expect(new Set(fontAudit.preloads)).toEqual(new Set([sans400Normal?.url, mono400Normal?.url]));
  expect(fontAudit.preloads).not.toContain(sans400Italic?.url);

  await page.goto("/404", { waitUntil: "networkidle" });
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
});

test("hides /notes from primary navigation, keeps email and mailto off the website, and keeps GPA and phone off /about", async ({
  page,
}) => {
  for (const route of ["/", "/about"] as const) {
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(route, { waitUntil: "networkidle" });

      await expect(page.locator('header nav a[href="/notes"]')).toHaveCount(0);
      await expect(page.locator('header nav a[href="/about"]')).toHaveCount(1);
      await expect(page.locator('header nav a[href="/omar-hamdan-cv.pdf"]')).toHaveCount(1);

      await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
      await expect(page.locator("[data-copy-email]")).toHaveCount(0);

      const pageHtml = await page.content();
      expect(pageHtml, `Unexpected tutamail reference on ${route}`).not.toMatch(/tutamail/i);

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
  expect(aboutText).toContain("Signal Processing and Communications");
  expect(aboutText).not.toContain("Signals & Systems");
});

test("homepage renders 3D Workbench Hero and interactive Work Selector without retired widgets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "networkidle" });

  await expect(page.locator("[data-niri-strip]")).toHaveCount(0);
  await expect(page.locator("[data-live-bench]")).toHaveCount(0);
  await expect(page.locator("[data-stm32-bench]")).toHaveCount(0);

  const hero = page.locator("[data-workbench-hero]");
  await expect(hero).toHaveCount(1);
  await expect(hero).toHaveAttribute("data-wb-state", "ready");
  await expect(hero).toHaveAttribute("data-wb-mode", "workbench-3d");

  const selector = page.locator(
    'section[aria-labelledby="selected-work-heading"] [data-work-selector]',
  );
  await expect(selector).toHaveAttribute("data-ws-ready", "true");
  await expect(selector.locator("[data-ws-item]")).toHaveCount(5);

  for (const [id, href] of [
    ["stm32-env-monitor", "/projects/stm32-env-monitor"],
    ["debian-home-server", "/projects/debian-home-server"],
    ["robot-car", "/projects/robot-car"],
  ] as const) {
    await selector.locator(`[data-ws-item="${id}"]`).click();
    await expect(selector.locator(`[data-ws-panel="${id}"] a[href="${href}"]`)).toBeVisible();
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

test("homepage 3D business card supports top-right flip, drag-to-flip physics, keyboard flip, inert focus isolation, idle tilt, and reduced motion", async ({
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
  expect(cardText).not.toMatch(/tutamail/i);
  expect(cardText).toContain("Email listed on CV PDF");
  expect(cardText).toContain("register-level C firmware");
  expect(cardText).not.toContain("deterministic C firmware");

  // Verify front links, zero email/mailto/copy-email UI, and >= 44px touch targets
  await expect(card.locator('a[href^="mailto:"]')).toHaveCount(0);
  await expect(card.locator("[data-copy-email]")).toHaveCount(0);
  await expect(card.locator("[data-copy-status]")).toHaveCount(0);
  const frontGithubLink = frontFace.locator('a[href="https://github.com/NoodleSoce"]');
  await expect(frontGithubLink).toHaveCount(1);
  await expect(frontFace.locator('a[href="https://portfolio.omarmaherh.workers.dev"]')).toHaveCount(
    1,
  );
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
    await expect(backFace.locator('a[href="/about"]')).toHaveCount(1);
    await expect(backFace.locator('a[href="https://github.com/NoodleSoce"]')).toHaveCount(1);
    await expect(backFace.locator('a[href="/omar-hamdan-cv.pdf"]')).toHaveCount(1);

    // Dragging back to front restores front face cleanly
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

    // Steep upward drag clamps rotX within 13deg and preserves clearance below the section heading
    const steepBox = await stage.boundingBox();
    expect(steepBox).not.toBeNull();
    if (steepBox) {
      const midX = steepBox.x + steepBox.width * 0.5;
      const startY = steepBox.y + steepBox.height * 0.5;

      await page.mouse.move(midX, startY);
      await page.mouse.down();
      await page.mouse.move(midX, startY - 260, { steps: 10 });
      await expect(card).toHaveAttribute("data-dragging", "true");
      await page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
      );

      const steepRx = await rotator.evaluate((el) =>
        Number.parseFloat(el.style.getPropertyValue("--card-rx")),
      );
      expect(Math.abs(steepRx)).toBeLessThanOrEqual(13.05);

      const [headingRect, rotatorRect] = await Promise.all([
        page.locator("#engineering-card-heading").boundingBox(),
        rotator.boundingBox(),
      ]);
      expect(headingRect).not.toBeNull();
      expect(rotatorRect).not.toBeNull();
      if (headingRect && rotatorRect) {
        expect(rotatorRect.y).toBeGreaterThan(headingRect.y + headingRect.height);
      }

      await page.mouse.up();
      await expect(card).toHaveAttribute("data-dragging", "false");
      await expect(card).toHaveAttribute("data-card-settled", "true");
    }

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
  await frontGithubLink.focus();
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
        await expect(page.locator("[data-workbench-hero]")).toHaveAttribute(
          "data-wb-state",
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

test("homepage Section 2 Work Selector supports filters, Pills/Grid views, live preview bar, 30/70 split, keyboard nav, and reduced motion", async ({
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

  const selector = page.locator("[data-work-selector]");
  const spotlight = selector.locator("[data-ws-spotlight]");
  const previewBar = selector.locator("[data-ws-preview-bar]");

  await expect(selector).toHaveAttribute("data-ws-ready", "true");
  await expect(selector).toHaveAttribute("data-ws-state", "list");
  await expect(selector).toHaveAttribute("data-ws-view", "pills");
  await expect(selector).toHaveAttribute("data-ws-filter", "all");
  await expect(spotlight).toHaveJSProperty("inert", true);
  await expect(previewBar).toBeHidden();
  await expect(selector.locator("[data-ws-item]:visible")).toHaveCount(5);

  // Content & factual guardrails on Section 2 prose
  const sectionText = (await selector.textContent()) ?? "";
  expect(sectionText).not.toMatch(/register-accurate|bit-accurate|exact c|timer irq|sunlu/i);
  expect(sectionText).not.toContain("+971");
  expect(sectionText).not.toContain("3.28");
  expect(sectionText).toContain("IN PROGRESS");
  expect(sectionText).toContain("TBD");
  expect(sectionText).toContain("proposed Rev 2");

  // Category filter pills: ALL | PROJECTS | LABS
  await selector.locator('[data-ws-filter-btn="project"]').click();
  await expect(selector).toHaveAttribute("data-ws-filter", "project");
  await expect(selector.locator("[data-ws-item]:visible")).toHaveCount(3);

  await selector.locator('[data-ws-filter-btn="lab"]').click();
  await expect(selector).toHaveAttribute("data-ws-filter", "lab");
  await expect(selector.locator("[data-ws-item]:visible")).toHaveCount(2);

  await selector.locator('[data-ws-filter-btn="all"]').click();
  await expect(selector).toHaveAttribute("data-ws-filter", "all");
  await expect(selector.locator("[data-ws-item]:visible")).toHaveCount(5);

  // State A (Alt): Compact Icon Grid + Live Preview Bar updating on hover/focus
  await selector.locator('[data-ws-view-btn="grid"]').click();
  await expect(selector).toHaveAttribute("data-ws-view", "grid");
  await expect(previewBar).toBeVisible();
  await expect(previewBar.locator("[data-ws-preview-serial]")).toHaveText("01");
  await expect(previewBar.locator("[data-ws-preview-status]")).toBeVisible();
  await expect(previewBar.locator("[data-ws-preview-status]")).toHaveText("COMPLETED");
  await expect(selector.locator('[data-ws-item="stm32-env-monitor"] .ws-item-title')).toHaveText(
    "STM32L476RG Environmental Monitor",
  );
  await expect(selector.locator("[data-ws-live-status]")).toContainText("grid view");

  const robotTile = selector.locator('[data-ws-item="robot-car"]');
  await robotTile.hover();
  await expect(previewBar.locator("[data-ws-preview-serial]")).toHaveText("03");
  await expect(previewBar.locator("[data-ws-preview-title]")).toHaveText(
    "3D-Printed Autonomous Robot Car",
  );

  // Opening State B from Grid via keyboard Enter
  await robotTile.focus();
  await page.keyboard.press("Enter");
  await expect(selector).toHaveAttribute("data-ws-state", "selected");
  await expect(selector).toHaveAttribute("data-ws-selected", "robot-car");
  await expect(spotlight).toHaveJSProperty("inert", false);
  await expect(previewBar).toBeHidden();

  const robotPanel = selector.locator('[data-ws-panel="robot-car"]');
  await expect(robotPanel).toBeVisible();
  await expect(robotPanel.locator("dl > div")).toHaveCount(3);
  await expect(robotPanel.locator('a[href="/projects/robot-car"]')).toBeVisible();
  await expect(robotPanel.locator('a[href="/labs/robot-car-sim"]')).toBeVisible();

  // Verify Desktop 30/70 Hero Split layout geometry once transition settles
  await expect
    .poll(async () => {
      const [rosterBox, spotlightBox, workspaceBox] = await Promise.all([
        selector.locator(".ws-roster-col").boundingBox(),
        spotlight.boundingBox(),
        selector.locator(".ws-workspace").boundingBox(),
      ]);
      if (!rosterBox || !spotlightBox || !workspaceBox || workspaceBox.width <= 0) {
        return null;
      }
      return {
        sideBySide: spotlightBox.x > rosterBox.x + rosterBox.width - 2,
        rosterShare: rosterBox.width / workspaceBox.width,
        spotlightShare: spotlightBox.width / workspaceBox.width,
      };
    })
    .toEqual({
      sideBySide: true,
      rosterShare: expect.any(Number),
      spotlightShare: expect.any(Number),
    });

  const splitMetrics = await selector.evaluate((root) => {
    const workspace = root.querySelector(".ws-workspace")?.getBoundingClientRect();
    const roster = root.querySelector(".ws-roster-col")?.getBoundingClientRect();
    const spot = root.querySelector("[data-ws-spotlight]")?.getBoundingClientRect();
    if (!workspace || !roster || !spot || workspace.width === 0) return null;
    return {
      rosterShare: roster.width / workspace.width,
      spotlightShare: spot.width / workspace.width,
    };
  });
  expect(splitMetrics).not.toBeNull();
  if (splitMetrics) {
    expect(splitMetrics.rosterShare).toBeGreaterThan(0.24);
    expect(splitMetrics.rosterShare).toBeLessThan(0.36);
    expect(splitMetrics.spotlightShare).toBeGreaterThan(0.62);
    expect(splitMetrics.spotlightShare).toBeLessThan(0.76);
  }

  // Filtering out the active locked-on item collapses cleanly back to Full List and updates Grid preview bar
  await selector.locator('[data-ws-filter-btn="lab"]').click();
  await expect(selector).toHaveAttribute("data-ws-state", "list");
  await expect(selector).toHaveAttribute("data-ws-selected", "");
  await expect(spotlight).toHaveJSProperty("inert", true);
  await expect(previewBar).toBeVisible();
  await expect(previewBar.locator("[data-ws-preview-serial]")).toHaveText("04");

  // Restore All + Pills and test full keyboard flow: ArrowDown / ArrowUp / Enter / Esc + focus restore
  await selector.locator('[data-ws-filter-btn="all"]').click();
  await selector.locator('[data-ws-view-btn="pills"]').click();
  await expect(selector).toHaveAttribute("data-ws-view", "pills");

  const item01 = selector.locator('[data-ws-item="stm32-env-monitor"]');
  const item02 = selector.locator('[data-ws-item="debian-home-server"]');
  const item03 = selector.locator('[data-ws-item="robot-car"]');

  await item01.focus();
  await page.keyboard.press("ArrowDown");
  await expect(item02).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(item03).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(item02).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(selector).toHaveAttribute("data-ws-state", "selected");
  await expect(selector).toHaveAttribute("data-ws-selected", "debian-home-server");
  await expect(selector.locator('[data-ws-panel="debian-home-server"]')).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(selector).toHaveAttribute("data-ws-state", "list");
  await expect(selector).toHaveAttribute("data-ws-selected", "");
  await expect(item02).toBeFocused();

  // Clicking [<- Full List] collapses back to State A and restores focus to triggering item
  await item01.click();
  await expect(selector).toHaveAttribute("data-ws-state", "selected");
  await selector.locator('[data-ws-panel="stm32-env-monitor"] [data-ws-back]').click();
  await expect(selector).toHaveAttribute("data-ws-state", "list");
  await expect(item01).toBeFocused();

  // Reduced motion disables spring/stagger transitions and swaps state cleanly
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(selector).toHaveAttribute("data-reduced-motion", "true");
  await selector.locator('[data-ws-item="lab-stm32-env-monitor"]').click();
  await expect(selector).toHaveAttribute("data-ws-state", "selected");
  const reducedMotionAnim = await selector
    .locator('[data-ws-panel="lab-stm32-env-monitor"] .ws-stagger-1')
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(reducedMotionAnim).toBe("none");

  const domCspViolations = await page.evaluate(() => window.__cspViolations ?? []);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(consoleCspMessages).toEqual([]);
  expect(domCspViolations).toEqual([]);
});

test("homepage Section 2 Work Selector passes axe, touch-target, mobile sheet, and overflow checks in Light and Dark at 1440px and 390px", async ({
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
        await page.goto("/", { waitUntil: "networkidle" });
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.locator("[data-workbench-hero]")).toHaveAttribute(
          "data-wb-state",
          "ready",
        );

        const selector = page.locator("[data-work-selector]");
        await expect(selector).toHaveAttribute("data-ws-ready", "true");

        const checkSectionQuality = async (phase: string) => {
          await page.evaluate(
            () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
          );

          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth,
          );
          expect(
            overflow,
            `Horizontal overflow in WorkSelector (${phase}, ${viewport.name}, ${theme})`,
          ).toBe(false);

          const targets = await selector.evaluate((root) => {
            const nodes = Array.from(root.querySelectorAll<HTMLElement>("button, a"));
            return nodes
              .filter((el) => {
                const style = getComputedStyle(el);
                if (style.display === "none" || style.visibility === "hidden") return false;
                const rect = el.getBoundingClientRect();
                return rect.width > 0 && rect.height > 0;
              })
              .map((el) => {
                const rect = el.getBoundingClientRect();
                return {
                  text: (el.textContent ?? "").trim().replace(/\s+/g, " "),
                  width: rect.width,
                  height: rect.height,
                  fontSize: Number.parseFloat(getComputedStyle(el).fontSize),
                };
              });
          });

          for (const target of targets) {
            expect(
              target.height,
              `Control "${target.text}" height < 44px (${phase}, ${viewport.name}, ${theme})`,
            ).toBeGreaterThanOrEqual(44);
            expect(
              target.width,
              `Control "${target.text}" width < 44px (${phase}, ${viewport.name}, ${theme})`,
            ).toBeGreaterThanOrEqual(44);
            expect(
              target.fontSize,
              `Control "${target.text}" font-size < 12px (${phase}, ${viewport.name}, ${theme})`,
            ).toBeGreaterThanOrEqual(12);
          }

          const axe = await new AxeBuilder({ page })
            .include('[data-home-section="work-selector"]')
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
            .analyze();
          expect(
            axe.violations,
            `Axe violations in WorkSelector (${phase}, ${viewport.name}, ${theme}):\n${JSON.stringify(
              axe.violations.map((v) => ({
                id: v.id,
                impact: v.impact,
                nodes: v.nodes.length,
                help: v.help,
              })),
              null,
              2,
            )}`,
          ).toEqual([]);
        };

        // 1. State A — Pills
        await checkSectionQuality("state-a-pills");

        // 2. State A — Grid + Live Preview Bar
        await selector.locator('[data-ws-view-btn="grid"]').click();
        await expect(selector.locator("[data-ws-preview-bar]")).toBeVisible();
        await checkSectionQuality("state-a-grid");

        // 3. State B — Locked-on across embedded (Teal), systems (Cobalt), and hardware (Orange)
        await selector.locator('[data-ws-item="stm32-env-monitor"]').click();
        await expect(selector.locator('[data-ws-panel="stm32-env-monitor"]')).toBeVisible();
        if (viewport.name === "mobile") {
          const mobileBack = selector.locator('[data-ws-panel="stm32-env-monitor"] [data-ws-back]');
          await expect(mobileBack).toContainText("Back to builds");
          await expect(mobileBack).toBeFocused();
          await expect(selector.locator(".ws-roster-col")).toBeHidden();
        }
        await checkSectionQuality("state-b-embedded");

        if (viewport.name === "mobile") {
          await selector.locator('[data-ws-panel="stm32-env-monitor"] [data-ws-back]').click();
          await expect(selector).toHaveAttribute("data-ws-state", "list");
          await expect(selector.locator('[data-ws-item="stm32-env-monitor"]')).toBeFocused();
        }

        await selector.locator('[data-ws-item="debian-home-server"]').click();
        await expect(selector.locator('[data-ws-panel="debian-home-server"]')).toBeVisible();
        await checkSectionQuality("state-b-systems");

        if (viewport.name === "mobile") {
          await selector.locator('[data-ws-panel="debian-home-server"] [data-ws-back]').click();
          await expect(selector).toHaveAttribute("data-ws-state", "list");
        }

        await selector.locator('[data-ws-item="robot-car"]').click();
        await expect(selector.locator('[data-ws-panel="robot-car"]')).toBeVisible();
        await checkSectionQuality("state-b-hardware");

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

test("homepage Section 1 3D Workbench Hero supports perimeter prop inspection, keyboard nav, reduced motion, mobile 2x2 grid, and zero axe violations", async ({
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

  // 1. Desktop (1440x900) Light & Dark: canvas geometry, zero overlap, click & keyboard inspect, axe
  for (const theme of THEMES) {
    const consoleErrors: string[] = [];
    const consoleCspMessages: string[] = [];
    const pageErrors: string[] = [];

    await page.setViewportSize({ width: 1440, height: 900 });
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
      const hero = page.locator("[data-workbench-hero]");
      await expect(hero).toHaveAttribute("data-wb-state", "ready");
      await expect(hero).toHaveAttribute("data-wb-mode", "workbench-3d");
      await expect(hero).toHaveAttribute("data-wb-inspecting", "false");

      // Privacy and truth checks on Section 1 copy
      const heroText = (await hero.textContent()) ?? "";
      expect(heroText).toContain("Omar Hamdan");
      expect(heroText).toContain("American University of Sharjah");
      expect(heroText).toContain("COE 497");
      expect(heroText).not.toContain("3.28");
      expect(heroText).not.toContain("+971");
      expect(heroText).not.toMatch(/register-accurate|bit-accurate|exact c|timer irq|sunlu/i);

      // Canvas fills hero and honors DPR <= 2 cap
      const canvasMetrics = await hero.locator("[data-wb-canvas]").evaluate((node) => {
        const canvas = node as HTMLCanvasElement;
        const rect = canvas.getBoundingClientRect();
        return {
          cssW: rect.width,
          cssH: rect.height,
          bufW: canvas.width,
          bufH: canvas.height,
        };
      });
      expect(canvasMetrics.cssW).toBeGreaterThanOrEqual(1400);
      expect(canvasMetrics.cssH).toBeGreaterThanOrEqual(850);
      expect(canvasMetrics.bufW).toBeLessThanOrEqual(Math.ceil(canvasMetrics.cssW * 2) + 2);
      expect(canvasMetrics.bufH).toBeLessThanOrEqual(Math.ceil(canvasMetrics.cssH * 2) + 2);

      // Perimeter prop hotspots and Hero theme toggle never overlap centered identity block, nameplate, or bottom scroll cue
      const overlapCheck = await hero.evaluate((root) => {
        const centerRect = root.querySelector("[data-wb-center]")?.getBoundingClientRect();
        const cueRect = root.querySelector("[data-wb-scroll-cue]")?.getBoundingClientRect();
        const engravingRect = root.querySelector(".wb-engraving-text")?.getBoundingClientRect();
        const themeToggleEl = root.querySelector<HTMLElement>(
          "[data-wb-theme-slot] [data-theme-toggle]",
        );
        const themeToggleRect = themeToggleEl?.getBoundingClientRect();
        const hotspots = Array.from(root.querySelectorAll<HTMLElement>("[data-wb-hotspot]")).map(
          (el) => ({
            id: el.dataset.wbProp ?? "",
            rect: el.getBoundingClientRect(),
          }),
        );
        const intersects = (a: DOMRect, b: DOMRect): boolean =>
          !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);

        const allToggles = Array.from(
          document.querySelectorAll<HTMLElement>("[data-theme-toggle]"),
        );
        const toggleIds = allToggles.map((el) => el.id).filter(Boolean);

        return {
          hasCenter: Boolean(centerRect),
          hasCue: Boolean(cueRect),
          hasThemeToggle: Boolean(themeToggleRect),
          toggleCount: allToggles.length,
          duplicateToggleIds: toggleIds.length !== new Set(toggleIds).size,
          toggleW: themeToggleRect?.width ?? 0,
          toggleH: themeToggleRect?.height ?? 0,
          hotspotCount: hotspots.length,
          overlapsCenter: centerRect
            ? hotspots.filter((h) => intersects(h.rect, centerRect)).map((h) => h.id)
            : ["missing-center"],
          overlapsCue: cueRect
            ? hotspots.filter((h) => intersects(h.rect, cueRect)).map((h) => h.id)
            : ["missing-cue"],
          toggleOverlapsHotspots: themeToggleRect
            ? hotspots.filter((h) => intersects(h.rect, themeToggleRect)).map((h) => h.id)
            : ["missing-toggle"],
          toggleOverlapsCenter:
            themeToggleRect && centerRect ? intersects(themeToggleRect, centerRect) : true,
          toggleOverlapsEngraving:
            themeToggleRect && engravingRect ? intersects(themeToggleRect, engravingRect) : true,
        };
      });
      expect(overlapCheck.hasCenter).toBe(true);
      expect(overlapCheck.hasCue).toBe(true);
      expect(overlapCheck.hasThemeToggle).toBe(true);
      expect(overlapCheck.toggleCount).toBe(2);
      expect(overlapCheck.duplicateToggleIds).toBe(false);
      expect(overlapCheck.toggleW).toBeGreaterThanOrEqual(44);
      expect(overlapCheck.toggleH).toBeGreaterThanOrEqual(44);
      expect(overlapCheck.hotspotCount).toBe(4);
      expect(overlapCheck.overlapsCenter).toEqual([]);
      expect(overlapCheck.overlapsCue).toEqual([]);
      expect(overlapCheck.toggleOverlapsHotspots).toEqual([]);
      expect(overlapCheck.toggleOverlapsCenter).toBe(false);
      expect(overlapCheck.toggleOverlapsEngraving).toBe(false);

      // Engraved mat nameplate is aria-hidden, non-interactive, and invisible at rest
      const engraving = hero.locator("[data-wb-engraving]");
      await expect(engraving).toHaveAttribute("aria-hidden", "true");
      await expect
        .poll(() =>
          engraving.evaluate((el) => ({
            opacity: getComputedStyle(el).opacity,
            pointerEvents: getComputedStyle(el).pointerEvents,
          })),
        )
        .toEqual({ opacity: "0", pointerEvents: "none" });

      // Idle axe check on Section 1
      const idleAxe = await new AxeBuilder({ page })
        .include('[data-home-section="workbench-hero"]')
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(idleAxe.violations).toEqual([]);

      // Click-to-inspect every real prop and verify verified links
      const propExpectations = [
        {
          id: "robot-car",
          links: ["/projects/robot-car", "/labs/robot-car-sim"],
        },
        {
          id: "stm32-env-monitor",
          links: ["/projects/stm32-env-monitor", "/labs/stm32-env-monitor"],
        },
        {
          id: "debian-home-server",
          links: ["/projects/debian-home-server"],
        },
        {
          id: "cv-about",
          links: ["/about", "/omar-hamdan-cv.pdf"],
        },
      ] as const;

      for (const prop of propExpectations) {
        const trigger = hero.locator(`[data-wb-hotspot][data-wb-prop="${prop.id}"]`);
        await trigger.click();
        await expect(hero).toHaveAttribute("data-wb-inspecting", "true");
        await expect(hero).toHaveAttribute("data-wb-selected", prop.id);
        const detail = hero.locator(`[data-wb-detail="${prop.id}"]`);
        await expect(detail).toBeVisible();
        for (const href of prop.links) {
          await expect(detail.locator(`a[href="${href}"]`)).toBeVisible();
        }
      }

      // Inspecting state: engraved nameplate fades in cleanly above the open inspection panel
      await expect.poll(() => engraving.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
      const [engravingBox, cvDetailBox] = await Promise.all([
        engraving.boundingBox(),
        hero.locator('[data-wb-detail="cv-about"]').boundingBox(),
      ]);
      expect(engravingBox).not.toBeNull();
      expect(cvDetailBox).not.toBeNull();
      if (engravingBox && cvDetailBox) {
        expect(engravingBox.y + engravingBox.height).toBeLessThan(cvDetailBox.y);
      }

      // Clicking Hero theme toggle while inspecting syncs Navbar toggle + localStorage and keeps inspector open
      const heroToggle = hero.locator("[data-wb-theme-slot] [data-theme-toggle]");
      const navToggle = page.locator("header[data-site-header] [data-theme-toggle]");
      const flippedTheme = theme === "light" ? "dark" : "light";
      const flippedLabel = flippedTheme === "dark" ? "CARBON" : "PAPER";
      const origLabel = theme === "dark" ? "CARBON" : "PAPER";

      await heroToggle.click();
      await expect(hero).toHaveAttribute("data-wb-inspecting", "true");
      await expect(page.locator("html")).toHaveAttribute("data-theme", flippedTheme);
      await expect(heroToggle).toHaveAttribute("aria-pressed", String(flippedTheme === "dark"));
      await expect(navToggle).toHaveAttribute("aria-pressed", String(flippedTheme === "dark"));
      await expect(heroToggle.locator("[data-theme-label]")).toHaveText(flippedLabel);
      await expect(navToggle.locator("[data-theme-label]")).toHaveText(flippedLabel);
      expect(await page.evaluate(() => localStorage.getItem("drafting-bench-theme"))).toBe(
        flippedTheme,
      );

      await heroToggle.click();
      await expect(hero).toHaveAttribute("data-wb-inspecting", "true");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(heroToggle).toHaveAttribute("aria-pressed", String(theme === "dark"));
      await expect(navToggle).toHaveAttribute("aria-pressed", String(theme === "dark"));
      await expect(heroToggle.locator("[data-theme-label]")).toHaveText(origLabel);
      await expect(navToggle.locator("[data-theme-label]")).toHaveText(origLabel);
      expect(await page.evaluate(() => localStorage.getItem("drafting-bench-theme"))).toBe(theme);
      // Clear persisted override so the next theme loop iteration follows emulated colorScheme
      await page.evaluate(() => localStorage.removeItem("drafting-bench-theme"));

      // Inspecting state axe check
      const inspectAxe = await new AxeBuilder({ page })
        .include('[data-home-section="workbench-hero"]')
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(inspectAxe.violations).toEqual([]);

      // Dismiss via Close button restores focus to triggering prop and hides engraving
      const cvClose = hero.locator('[data-wb-detail="cv-about"] [data-wb-close]');
      await cvClose.click();
      await expect(hero).toHaveAttribute("data-wb-inspecting", "false");
      await expect(hero.locator('[data-wb-hotspot][data-wb-prop="cv-about"]')).toBeFocused();
      await expect.poll(() => engraving.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");

      // Keyboard-only inspect with Enter and dismiss with Escape
      const stm32Hotspot = hero.locator('[data-wb-hotspot][data-wb-prop="stm32-env-monitor"]');
      await stm32Hotspot.focus();
      await page.keyboard.press("Enter");
      await expect(hero).toHaveAttribute("data-wb-selected", "stm32-env-monitor");
      await expect(hero.locator('[data-wb-detail="stm32-env-monitor"]')).toBeVisible();
      await expect.poll(() => engraving.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");

      await page.keyboard.press("Escape");
      await expect(hero).toHaveAttribute("data-wb-inspecting", "false");
      await expect(stm32Hotspot).toBeFocused();
      await expect.poll(() => engraving.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");

      // Reduced motion disables engraving transition and swaps opacity instantaneously
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await expect(hero).toHaveAttribute("data-reduced-motion", "true");
      await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
      const reducedTransition = await engraving.evaluate((el) => {
        const s = getComputedStyle(el);
        return { prop: s.transitionProperty, duration: s.transitionDuration };
      });
      expect(
        reducedTransition.prop === "none" || Number.parseFloat(reducedTransition.duration) <= 0.001,
      ).toBe(true);
      await hero.locator('[data-wb-hotspot][data-wb-prop="robot-car"]').click();
      await expect(hero.locator('[data-wb-detail="robot-car"]')).toBeVisible();
      await expect(engraving).toHaveCSS("opacity", "1");
      await page.keyboard.press("Escape");
      await expect(hero).toHaveAttribute("data-wb-inspecting", "false");
      await expect(engraving).toHaveCSS("opacity", "0");

      // Compact desktop (1024x768): Hero theme toggle stays cleanly clear of prop 02 / STM32L476RG
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
      );
      const compactClearance = await hero.evaluate((root) => {
        const toggleRect = root
          .querySelector<HTMLElement>("[data-wb-theme-slot] [data-theme-toggle]")
          ?.getBoundingClientRect();
        const prop02Rect = root
          .querySelector<HTMLElement>('[data-wb-hotspot][data-wb-prop="stm32-env-monitor"]')
          ?.getBoundingClientRect();
        if (!toggleRect || !prop02Rect) return null;
        return {
          intersects: !(
            toggleRect.right <= prop02Rect.left ||
            toggleRect.left >= prop02Rect.right ||
            toggleRect.bottom <= prop02Rect.top ||
            toggleRect.top >= prop02Rect.bottom
          ),
          verticalGap: prop02Rect.top - toggleRect.bottom,
        };
      });
      expect(compactClearance).not.toBeNull();
      expect(compactClearance?.intersects).toBe(false);
      await page.setViewportSize({ width: 1440, height: 900 });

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

  // 2. Mobile (390x844) Light & Dark: skips 3D canvas, renders crisp 2x2 tactile card grid
  for (const theme of THEMES) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
    await page.goto("/", { waitUntil: "networkidle" });

    const hero = page.locator("[data-workbench-hero]");
    await expect(hero).toHaveAttribute("data-wb-state", "ready");
    await expect(hero).toHaveAttribute("data-wb-mode", "mobile-grid");
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
    await expect(hero.locator("[data-wb-canvas]")).toBeHidden();
    await expect(hero.locator("[data-wb-engraving]")).toBeHidden();

    // Mobile Hero theme toggle meets 44px target and stays clear of centered hero identity
    const mobileToggleCheck = await hero.evaluate((root) => {
      const toggleRect = root
        .querySelector<HTMLElement>("[data-wb-theme-slot] [data-theme-toggle]")
        ?.getBoundingClientRect();
      const centerRect = root
        .querySelector<HTMLElement>("[data-wb-center]")
        ?.getBoundingClientRect();
      if (!toggleRect || !centerRect) return null;
      return {
        w: toggleRect.width,
        h: toggleRect.height,
        overlapsCenter: !(
          toggleRect.right <= centerRect.left ||
          toggleRect.left >= centerRect.right ||
          toggleRect.bottom <= centerRect.top ||
          toggleRect.top >= centerRect.bottom
        ),
      };
    });
    expect(mobileToggleCheck).not.toBeNull();
    expect(mobileToggleCheck?.w ?? 0).toBeGreaterThanOrEqual(44);
    expect(mobileToggleCheck?.h ?? 0).toBeGreaterThanOrEqual(44);
    expect(mobileToggleCheck?.overlapsCenter).toBe(false);

    const mobileCards = hero.locator("[data-wb-mobile-card]");
    await expect(mobileCards).toHaveCount(4);

    // Touch targets >= 44px and zero horizontal overflow
    const cardSizes = await mobileCards.evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return { w: rect.width, h: rect.height };
      }),
    );
    for (const size of cardSizes) {
      expect(size.w).toBeGreaterThanOrEqual(44);
      expect(size.h).toBeGreaterThanOrEqual(44);
    }

    const overflowIdle = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflowIdle).toBe(false);

    // Tap card to inspect, check links, zero toggle overlap & axe, dismiss with Close
    await hero.locator('[data-wb-mobile-card][data-wb-prop="stm32-env-monitor"]').click();
    await expect(hero.locator('[data-wb-detail="stm32-env-monitor"]')).toBeVisible();
    await expect(
      hero.locator('[data-wb-detail="stm32-env-monitor"] a[href="/labs/stm32-env-monitor"]'),
    ).toBeVisible();

    const mobileInspectToggleOverlap = await hero.evaluate((root) => {
      const toggleRect = root
        .querySelector<HTMLElement>("[data-wb-theme-slot] [data-theme-toggle]")
        ?.getBoundingClientRect();
      const centerRect = root
        .querySelector<HTMLElement>("[data-wb-center]")
        ?.getBoundingClientRect();
      if (!toggleRect || !centerRect) return true;
      return !(
        toggleRect.right <= centerRect.left ||
        toggleRect.left >= centerRect.right ||
        toggleRect.bottom <= centerRect.top ||
        toggleRect.top >= centerRect.bottom
      );
    });
    expect(mobileInspectToggleOverlap).toBe(false);

    const overflowInspect = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflowInspect).toBe(false);

    const mobileAxe = await new AxeBuilder({ page })
      .include('[data-home-section="workbench-hero"]')
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(mobileAxe.violations).toEqual([]);

    await hero.locator('[data-wb-detail="stm32-env-monitor"] [data-wb-close]').click();
    await expect(hero).toHaveAttribute("data-wb-inspecting", "false");
  }
});

test("homepage hides header at scrollY=0, reveals on scroll past hero, enables desktop-only scroll snap, and leaves inner routes unchanged", async ({
  page,
}) => {
  // Desktop normal motion: header hidden at top, scroll snap enabled
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await page.goto("/", { waitUntil: "networkidle" });

  const header = page.locator("header[data-site-header]");
  const hero = page.locator("[data-workbench-hero]");
  await expect(hero).toHaveAttribute("data-wb-state", "ready");
  await expect(header).toHaveAttribute("data-hide-at-top", "true");
  await expect(header).toHaveAttribute("data-header-visible", "false");
  await expect(header).toHaveJSProperty("inert", true);
  await expect(header).toHaveAttribute("aria-hidden", "true");

  // Skip-to-content link remains first tab stop at top of DOM and skips inert header into <main>
  await page.keyboard.press("Tab");
  await expect(page.locator("a.skip-link")).toBeFocused();
  await page.keyboard.press("Tab");
  const focusInHeader = await page.evaluate(() => {
    const hdr = document.querySelector("header[data-site-header]");
    return hdr ? hdr.contains(document.activeElement) : false;
  });
  expect(focusInHeader).toBe(false);
  const focusInMain = await page.evaluate(() => {
    const main = document.getElementById("main-content");
    return main ? main.contains(document.activeElement) : false;
  });
  expect(focusInMain).toBe(true);

  // Native CSS scroll snap active on desktop (>= 1024x700) with no-preference motion (mandatory + stop: always)
  const desktopSnap = await page.evaluate(() => ({
    type: getComputedStyle(document.documentElement).scrollSnapType,
    sectionStops: Array.from(document.querySelectorAll(".home-snap-section")).map((el) => ({
      id: el.id || el.getAttribute("data-home-section") || "",
      align: getComputedStyle(el).scrollSnapAlign,
      stop: getComputedStyle(el).scrollSnapStop,
    })),
  }));
  expect(desktopSnap.type).toContain("mandatory");
  expect(desktopSnap.type).toMatch(/^y\b/);
  expect(desktopSnap.sectionStops.length).toBeGreaterThanOrEqual(3);
  for (const sec of desktopSnap.sectionStops) {
    expect(sec.align, `Expected scroll-snap-align: start on ${sec.id}`).toBe("start");
    expect(sec.stop, `Expected scroll-snap-stop: always on ${sec.id}`).toBe("always");
  }

  // Scroll to Section 2: header reveals smoothly, heading clears revealed navbar, Hero pauses rAF
  await page.evaluate(() => {
    document.getElementById("selected-work")?.scrollIntoView({ behavior: "instant" });
  });
  await expect(header).toHaveAttribute("data-header-visible", "true");
  await expect(header).toHaveJSProperty("inert", false);
  await expect(header).not.toHaveAttribute("aria-hidden", "true");
  await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
  await expect.poll(async () => Math.round((await header.boundingBox())?.y ?? -999)).toBe(0);

  const [headerBox, workHeadingBox, workContainerBox] = await Promise.all([
    header.boundingBox(),
    page.locator("#selected-work-heading").boundingBox(),
    page.locator("#selected-work > .bench-container").boundingBox(),
  ]);
  expect(headerBox).not.toBeNull();
  expect(workHeadingBox).not.toBeNull();
  expect(workContainerBox).not.toBeNull();
  if (headerBox && workHeadingBox && workContainerBox) {
    const headerBottom = headerBox.y + headerBox.height;
    expect(workHeadingBox.y).toBeGreaterThanOrEqual(headerBottom + 8);
    // Default Selected Work sits vertically centered in the visible space below the revealed navbar
    const expectedCenterY = headerBottom + (900 - headerBottom) / 2;
    const actualCenterY = workContainerBox.y + workContainerBox.height / 2;
    expect(Math.abs(actualCenterY - expectedCenterY)).toBeLessThanOrEqual(4);
  }

  // Revealed header ThemeToggle works cleanly on homepage and stays synced with Hero toggle
  const toggle = header.locator("[data-theme-toggle]");
  const heroToggle = hero.locator("[data-wb-theme-slot] [data-theme-toggle]");
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(heroToggle).toHaveAttribute("aria-pressed", "true");
  await expect(heroToggle.locator("[data-theme-label]")).toHaveText("CARBON");
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(heroToggle).toHaveAttribute("aria-pressed", "false");
  await expect(heroToggle.locator("[data-theme-label]")).toHaveText("PAPER");

  // Scroll to Section 3: heading clears revealed navbar and card fits cleanly in viewport
  await page.evaluate(() => {
    document.getElementById("engineering-card")?.scrollIntoView({ behavior: "instant" });
  });
  await expect(header).toHaveAttribute("data-header-visible", "true");
  const [headerBox3, cardHeadingBox, cardStageBox] = await Promise.all([
    header.boundingBox(),
    page.locator("#engineering-card-heading").boundingBox(),
    page.locator("[data-card-stage]").boundingBox(),
  ]);
  expect(headerBox3).not.toBeNull();
  expect(cardHeadingBox).not.toBeNull();
  expect(cardStageBox).not.toBeNull();
  if (headerBox3 && cardHeadingBox && cardStageBox) {
    expect(cardHeadingBox.y).toBeGreaterThanOrEqual(headerBox3.y + headerBox3.height + 8);
    expect(cardStageBox.y + cardStageBox.height).toBeLessThanOrEqual(905);
  }

  // Scroll back to top: header hides again and becomes inert
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await expect(header).toHaveAttribute("data-header-visible", "false");
  await expect(header).toHaveJSProperty("inert", true);

  // Reduced motion disables scroll snap on desktop
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reducedSnap = await page.evaluate(
    () => getComputedStyle(document.documentElement).scrollSnapType,
  );
  expect(reducedSnap).toBe("none");

  // Short viewport (< 700px height) disables scroll snap even on desktop width
  await page.setViewportSize({ width: 1440, height: 650 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const shortViewportSnap = await page.evaluate(
    () => getComputedStyle(document.documentElement).scrollSnapType,
  );
  expect(shortViewportSnap).toBe("none");

  // Mobile disables scroll snap even with normal motion
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const mobileSnap = await page.evaluate(
    () => getComputedStyle(document.documentElement).scrollSnapType,
  );
  expect(mobileSnap).toBe("none");

  // Inner routes are completely unaffected (header visible at top, no scroll snap)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/about", { waitUntil: "networkidle" });
  const innerHeader = page.locator("header[data-site-header]");
  await expect(innerHeader).not.toHaveAttribute("data-hide-at-top", "true");
  await expect(innerHeader).toHaveJSProperty("inert", false);
  await expect(innerHeader).toBeVisible();
  const innerSnap = await page.evaluate(
    () => getComputedStyle(document.documentElement).scrollSnapType,
  );
  expect(innerSnap).toBe("none");
});

test("WorkSelector regressions: collapseToList preserves scroll position for units 04/05 and view toggle collapses State B", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await page.goto("/", { waitUntil: "networkidle" });

  // Snap cleanly to Section 2
  await page.evaluate(() => {
    document.getElementById("selected-work")?.scrollIntoView({ behavior: "instant" });
  });
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

  const selector = page.locator("[data-work-selector]");
  await expect(selector).toHaveAttribute("data-ws-ready", "true");

  const scrollBaseline = await page.evaluate(() => window.scrollY);

  // 1. Selecting unit 05 and collapsing via Esc does not yank viewport scroll
  const unit05 = selector.locator('[data-ws-item="lab-robot-car-sim"]');
  await unit05.click();
  await expect(selector).toHaveAttribute("data-ws-selected", "lab-robot-car-sim");
  await page.keyboard.press("Escape");
  await expect(selector).toHaveAttribute("data-ws-state", "list");
  await expect(unit05).toBeFocused();
  const scrollAfterEsc = await page.evaluate(() => window.scrollY);
  expect(Math.abs(scrollAfterEsc - scrollBaseline)).toBeLessThanOrEqual(4);

  // Selecting unit 04 and collapsing via [<- Full List] does not yank viewport scroll
  const unit04 = selector.locator('[data-ws-item="lab-stm32-env-monitor"]');
  await unit04.click();
  await expect(selector).toHaveAttribute("data-ws-selected", "lab-stm32-env-monitor");
  await selector.locator('[data-ws-panel="lab-stm32-env-monitor"] [data-ws-back]').click();
  await expect(selector).toHaveAttribute("data-ws-state", "list");
  await expect(unit04).toBeFocused();
  const scrollAfterBack = await page.evaluate(() => window.scrollY);
  expect(Math.abs(scrollAfterBack - scrollBaseline)).toBeLessThanOrEqual(4);

  // 2. Clicking [Grid] or [Pills] while in State B collapses selectedId = null immediately
  await selector.locator('[data-ws-item="stm32-env-monitor"]').click();
  await expect(selector).toHaveAttribute("data-ws-state", "selected");
  await selector.locator('[data-ws-view-btn="grid"]').click();
  await expect(selector).toHaveAttribute("data-ws-state", "list");
  await expect(selector).toHaveAttribute("data-ws-selected", "");
  await expect(selector).toHaveAttribute("data-ws-view", "grid");
  await expect(selector.locator("[data-ws-preview-bar]")).toBeVisible();

  // Clicking [Pills] from State B while in grid view collapses to Pills full list
  await selector.locator('[data-ws-item="robot-car"]').click();
  await expect(selector).toHaveAttribute("data-ws-state", "selected");
  await selector.locator('[data-ws-view-btn="pills"]').click();
  await expect(selector).toHaveAttribute("data-ws-state", "list");
  await expect(selector).toHaveAttribute("data-ws-selected", "");
  await expect(selector).toHaveAttribute("data-ws-view", "pills");
  await expect(selector.locator("[data-ws-preview-bar]")).toBeHidden();

  // Clicking [Pills] from State B while already in pills view still collapses cleanly to full list
  await selector.locator('[data-ws-item="debian-home-server"]').click();
  await expect(selector).toHaveAttribute("data-ws-state", "selected");
  await selector.locator('[data-ws-view-btn="pills"]').click();
  await expect(selector).toHaveAttribute("data-ws-state", "list");
  await expect(selector).toHaveAttribute("data-ws-selected", "");
  await expect(selector).toHaveAttribute("data-ws-view", "pills");
});

test("project page /projects/stm32-env-monitor renders native MathML with zero KaTeX assets, overflow, CSP, or axe issues", async ({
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
      const katexAssetRequests: string[] = [];

      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ colorScheme: theme });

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
      const onRequest = (req: { url: () => string }) => {
        if (/katex/i.test(req.url())) {
          katexAssetRequests.push(req.url());
        }
      };

      page.on("console", onConsole);
      page.on("pageerror", onPageError);
      page.on("request", onRequest);

      try {
        const response = await page.goto("/projects/stm32-env-monitor", {
          waitUntil: "networkidle",
        });
        expect(response?.status()).toBe(200);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.locator('link[href*="katex" i]')).toHaveCount(0);

        const mathMetrics = await page.evaluate(() => {
          const allMath = Array.from(document.querySelectorAll("article math"));
          const blockMath = Array.from(document.querySelectorAll('article math[display="block"]'));
          const displayRegions = Array.from(document.querySelectorAll("article .katex-display"));
          const visibleAnnotations = Array.from(
            document.querySelectorAll("article math annotation"),
          )
            .filter((el) => {
              const rect = el.getBoundingClientRect();
              return rect.width > 0 || rect.height > 0;
            })
            .map((el) => el.textContent ?? "");

          return {
            totalCount: allMath.length,
            renderedCount: allMath.filter((el) => {
              const rect = el.getBoundingClientRect();
              return rect.width > 0 && rect.height > 0;
            }).length,
            blockCount: blockMath.length,
            displayRegionCount: displayRegions.length,
            displayRegionsValid: displayRegions.every(
              (el) =>
                el.getAttribute("role") === "region" &&
                el.getAttribute("tabindex") === "0" &&
                el.querySelector('math[display="block"]') !== null &&
                el.getBoundingClientRect().right <= window.innerWidth + 1,
            ),
            overflowX: document.documentElement.scrollWidth > window.innerWidth,
            visibleAnnotations,
          };
        });

        expect(mathMetrics.blockCount).toBe(2);
        expect(mathMetrics.displayRegionCount).toBe(2);
        expect(mathMetrics.displayRegionsValid).toBe(true);
        expect(mathMetrics.totalCount).toBeGreaterThanOrEqual(10);
        expect(mathMetrics.renderedCount).toBe(mathMetrics.totalCount);
        expect(mathMetrics.visibleAnnotations).toEqual([]);
        expect(
          mathMetrics.overflowX,
          `Horizontal overflow on /projects/stm32-env-monitor at ${viewport.width}x${viewport.height} (${theme})`,
        ).toBe(false);

        expect(
          katexAssetRequests,
          `Unexpected KaTeX asset requests on /projects/stm32-env-monitor (${viewport.name}, ${theme})`,
        ).toEqual([]);

        const domCspViolations = await page.evaluate(() => window.__cspViolations ?? []);
        expect(consoleErrors).toEqual([]);
        expect(pageErrors).toEqual([]);
        expect(consoleCspMessages).toEqual([]);
        expect(domCspViolations).toEqual([]);

        const axeResults = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect(
          axeResults.violations,
          `Axe violations on /projects/stm32-env-monitor (${viewport.name}, ${theme})`,
        ).toEqual([]);
      } finally {
        page.off("console", onConsole);
        page.off("pageerror", onPageError);
        page.off("request", onRequest);
      }
    }
  }
});

test("WorkbenchHero mobile (390x844) avoids desktop canvas chunk, passes axe/CSP, and lazily loads on widening >= 768px", async ({
  page,
  request,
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

  const engineChunkPattern = /\/_astro\/engine\.[A-Za-z0-9_-]+\.js$/;
  const heroEntryPattern = /\/_astro\/WorkbenchHero\..+\.js$/;

  // 1. Mobile (390x844) in both Light & Dark: zero desktop engine chunk requests, clean a11y/CSP
  for (const theme of THEMES) {
    const consoleErrors: string[] = [];
    const consoleCspMessages: string[] = [];
    const pageErrors: string[] = [];
    const engineRequests: string[] = [];
    let heroEntryUrl = "";

    await page.setViewportSize({ width: 390, height: 844 });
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
    const onRequest = (req: { url: () => string }) => {
      const url = req.url();
      if (engineChunkPattern.test(url)) {
        engineRequests.push(url);
      }
      if (heroEntryPattern.test(url)) {
        heroEntryUrl = url;
      }
    };

    page.on("console", onConsole);
    page.on("pageerror", onPageError);
    page.on("request", onRequest);

    try {
      await page.goto("/", { waitUntil: "networkidle" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

      const hero = page.locator("[data-workbench-hero]");
      await expect(hero).toHaveAttribute("data-wb-state", "ready");
      await expect(hero).toHaveAttribute("data-wb-mode", "mobile-grid");
      await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
      await expect(hero.locator("[data-wb-canvas]")).toBeHidden();

      // Mobile interaction works cleanly without fetching the desktop Canvas engine chunk
      await hero.locator('[data-wb-mobile-card][data-wb-prop="robot-car"]').click();
      await expect(hero.locator('[data-wb-detail="robot-car"]')).toBeVisible();
      await hero.locator('[data-wb-detail="robot-car"] [data-wb-close]').click();
      await expect(hero).toHaveAttribute("data-wb-inspecting", "false");

      expect(
        engineRequests,
        `Expected zero desktop workbench engine requests on mobile (${theme})`,
      ).toEqual([]);

      const loadedScripts = await page.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((name) => name.includes("/_astro/") && name.endsWith(".js")),
      );
      expect(loadedScripts.some((url) => engineChunkPattern.test(url))).toBe(false);

      const resolvedEntryUrl =
        heroEntryUrl || loadedScripts.find((url) => heroEntryPattern.test(url)) || "";
      expect(resolvedEntryUrl).not.toBe("");
      const entryRes = await request.get(resolvedEntryUrl);
      expect(entryRes.status()).toBe(200);
      const entryBytes = (await entryRes.body()).byteLength;
      expect(entryBytes).toBeGreaterThan(0);
      expect(entryBytes).toBeLessThan(8000);

      const mobileAxe = await new AxeBuilder({ page })
        .include('[data-home-section="workbench-hero"]')
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(mobileAxe.violations).toEqual([]);

      const domCspViolations = await page.evaluate(() => window.__cspViolations ?? []);
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(consoleCspMessages).toEqual([]);
      expect(domCspViolations).toEqual([]);
    } finally {
      page.off("console", onConsole);
      page.off("pageerror", onPageError);
      page.off("request", onRequest);
    }
  }

  // 2. Widening viewport past 768px lazily fetches and mounts the desktop Canvas engine once
  const lazyEngineRequests: string[] = [];
  const onLazyRequest = (req: { url: () => string }) => {
    if (engineChunkPattern.test(req.url())) {
      lazyEngineRequests.push(req.url());
    }
  };
  page.on("request", onLazyRequest);
  try {
    const hero = page.locator("[data-workbench-hero]");
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(hero).toHaveAttribute("data-wb-mode", "workbench-3d");
    await expect
      .poll(() =>
        hero.locator("[data-wb-canvas]").evaluate((node) => (node as HTMLCanvasElement).width),
      )
      .toBeGreaterThanOrEqual(1400);
    expect(lazyEngineRequests).toHaveLength(1);
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");

    // Narrowing back below 768px disposes backing buffers; widening again reuses loaded module
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(hero).toHaveAttribute("data-wb-mode", "mobile-grid");
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
    const disposedSize = await hero.locator("[data-wb-canvas]").evaluate((node) => {
      const c = node as HTMLCanvasElement;
      return { w: c.width, h: c.height };
    });
    expect(disposedSize).toEqual({ w: 0, h: 0 });

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(hero).toHaveAttribute("data-wb-mode", "workbench-3d");
    await expect
      .poll(() =>
        hero.locator("[data-wb-canvas]").evaluate((node) => (node as HTMLCanvasElement).width),
      )
      .toBeGreaterThanOrEqual(1400);
    expect(lazyEngineRequests).toHaveLength(1);
  } finally {
    page.off("request", onLazyRequest);
  }
});

test("WorkbenchHero desktop (1440x900) renders Light/Dark canvas with zero shadowBlur, responds to pointer/keyboard, and settles rAF to 0 FPS", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    window.__rafCallbackCount = 0;
    window.__shadowBlurWrites = 0;

    document.addEventListener("securitypolicyviolation", (event) => {
      window.__cspViolations?.push({
        violatedDirective: event.violatedDirective,
        effectiveDirective: event.effectiveDirective,
        blockedURI: event.blockedURI,
      });
    });

    const origRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
      origRaf((timestamp) => {
        window.__rafCallbackCount = (window.__rafCallbackCount ?? 0) + 1;
        callback(timestamp);
      });

    const desc = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, "shadowBlur");
    if (desc?.set && desc.get) {
      const origGet = desc.get;
      const origSet = desc.set;
      Object.defineProperty(CanvasRenderingContext2D.prototype, "shadowBlur", {
        configurable: true,
        enumerable: desc.enumerable ?? true,
        get() {
          return origGet.call(this);
        },
        set(value: number) {
          if (Number(value) > 0) {
            window.__shadowBlurWrites = (window.__shadowBlurWrites ?? 0) + 1;
          }
          origSet.call(this, value);
        },
      });
    }
  });

  const engineChunkPattern = /\/_astro\/engine\.[A-Za-z0-9_-]+\.js$/;

  const measureIdleRafDelta = async (): Promise<number> =>
    page.evaluate(async () => {
      const start = window.__rafCallbackCount ?? 0;
      await new Promise<void>((resolve) => {
        window.setTimeout(() => resolve(), 250);
      });
      return (window.__rafCallbackCount ?? 0) - start;
    });

  const readCanvasMatLuma = async (): Promise<number> =>
    page.locator("[data-wb-canvas]").evaluate((node) => {
      const canvas = node as HTMLCanvasElement;
      const ctx = canvas.getContext("2d");
      if (!ctx || canvas.width === 0 || canvas.height === 0) return -1;
      // Offset 12px from the center major grid intersection to sample open ESD mat fill
      const [r = 0, g = 0, b = 0] = ctx.getImageData(
        Math.floor(canvas.width * 0.5) + 12,
        Math.floor(canvas.height * 0.5) + 12,
        1,
        1,
      ).data;
      return (r + g + b) / 3;
    });

  for (const theme of THEMES) {
    const consoleErrors: string[] = [];
    const consoleCspMessages: string[] = [];
    const pageErrors: string[] = [];
    const engineRequests: string[] = [];

    await page.setViewportSize({ width: 1440, height: 900 });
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
    const onRequest = (req: { url: () => string }) => {
      if (engineChunkPattern.test(req.url())) {
        engineRequests.push(req.url());
      }
    };

    page.on("console", onConsole);
    page.on("pageerror", onPageError);
    page.on("request", onRequest);

    try {
      await page.goto("/", { waitUntil: "networkidle" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

      const hero = page.locator("[data-workbench-hero]");
      await expect(hero).toHaveAttribute("data-wb-state", "ready");
      await expect(hero).toHaveAttribute("data-wb-mode", "workbench-3d");
      await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
      const loadedEngineScripts = await page.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((name) => /\/_astro\/engine\.[A-Za-z0-9_-]+\.js$/.test(name)),
      );
      expect(engineRequests.length + loadedEngineScripts.length).toBeGreaterThanOrEqual(1);

      // Verify theme-appropriate canvas paint
      const initialLuma = await readCanvasMatLuma();
      if (theme === "light") {
        expect(initialLuma).toBeGreaterThan(180);
      } else {
        expect(initialLuma).toBeGreaterThanOrEqual(0);
        expect(initialLuma).toBeLessThan(70);
      }

      // Initial idle state runs at 0 FPS (zero rAF callbacks while untouched)
      expect(await measureIdleRafDelta()).toBe(0);

      // Pointer parallax wakes rAF and settles cleanly back to 0 FPS once stationary
      const beforePointer = await page.evaluate(() => window.__rafCallbackCount ?? 0);
      await page.mouse.move(280, 260);
      await page.mouse.move(1140, 620);
      await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
      const afterPointer = await page.evaluate(() => window.__rafCallbackCount ?? 0);
      expect(afterPointer).toBeGreaterThan(beforePointer);
      expect(await measureIdleRafDelta()).toBe(0);

      // Keyboard focus + Enter opens inspection, wakes rAF, and settles back to 0 FPS
      const beforeKeyboard = await page.evaluate(() => window.__rafCallbackCount ?? 0);
      const robotHotspot = hero.locator('[data-wb-hotspot][data-wb-prop="robot-car"]');
      await robotHotspot.focus();
      await page.keyboard.press("Enter");
      await expect(hero).toHaveAttribute("data-wb-selected", "robot-car");
      await expect(hero.locator('[data-wb-detail="robot-car"]')).toBeVisible();
      await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
      const afterKeyboard = await page.evaluate(() => window.__rafCallbackCount ?? 0);
      expect(afterKeyboard).toBeGreaterThan(beforeKeyboard);
      expect(await measureIdleRafDelta()).toBe(0);

      // Escape dismisses inspection and settles back to 0 FPS
      await page.keyboard.press("Escape");
      await expect(hero).toHaveAttribute("data-wb-inspecting", "false");
      await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
      expect(await measureIdleRafDelta()).toBe(0);

      // Theme toggle repaints canvas cleanly and returns to 0 FPS
      const heroToggle = hero.locator("[data-wb-theme-slot] [data-theme-toggle]");
      const flippedTheme = theme === "light" ? "dark" : "light";
      await heroToggle.click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", flippedTheme);
      await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
      await expect
        .poll(() => readCanvasMatLuma())
        .toBeGreaterThanOrEqual(flippedTheme === "light" ? 180 : 0);
      if (flippedTheme === "dark") {
        await expect.poll(() => readCanvasMatLuma()).toBeLessThan(70);
      }
      expect(await measureIdleRafDelta()).toBe(0);

      // Restore theme override so next iteration honors emulated colorScheme
      await heroToggle.click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
      await page.evaluate(() => localStorage.removeItem("drafting-bench-theme"));

      // Zero per-frame (or bake-time) ctx.shadowBlur > 0 writes across the entire session
      const shadowBlurWrites = await page.evaluate(() => window.__shadowBlurWrites ?? -1);
      expect(shadowBlurWrites).toBe(0);

      const domCspViolations = await page.evaluate(() => window.__cspViolations ?? []);
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(consoleCspMessages).toEqual([]);
      expect(domCspViolations).toEqual([]);
    } finally {
      page.off("console", onConsole);
      page.off("pageerror", onPageError);
      page.off("request", onRequest);
    }
  }
});

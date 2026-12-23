import { expect, test } from "@playwright/test";
import {
  attachRuntimeMonitors,
  expectNoAxeViolations,
  expectNoHorizontalOverflow,
  installCspObserver,
  ROUTES,
  THEMES,
  VIEWPORTS,
  waitForInteractiveReady,
} from "./helpers";

for (const route of ROUTES) {
  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      test(`${route} [${viewport.name} ${viewport.width}x${viewport.height}, ${theme}]`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.emulateMedia({ colorScheme: theme });
        await installCspObserver(page);
        const monitor = attachRuntimeMonitors(page);

        try {
          const response = await page.goto(route, { waitUntil: "networkidle" });
          expect(response, `Expected HTTP response for ${route}`).not.toBeNull();
          expect(response?.status(), `Expected HTTP 200 for ${route}`).toBe(200);

          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

          // Wait deterministically for fonts, interactive benches, and one paint frame to settle.
          await waitForInteractiveReady(page);
          await monitor.assertClean(`on ${route}`);

          // Privacy guard: keep contact email strictly off all rendered website routes
          await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
          await expect(page.locator("[data-copy-email]")).toHaveCount(0);
          const pageHtml = await page.content();
          expect(pageHtml, `Unexpected tutamail reference on ${route}`).not.toMatch(/tutamail/i);

          await expectNoAxeViolations(page, {
            label: `Axe violations on ${route} (${viewport.name}, ${theme})`,
          });
        } finally {
          monitor.detach();
        }
      });
    }
  }
}

test("ThemeToggle persists theme in localStorage across reloads with zero console or CSP errors", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await installCspObserver(page);
  const monitor = attachRuntimeMonitors(page);

  try {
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

    await monitor.assertClean();
  } finally {
    monitor.detach();
  }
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

test("project page /projects/stm32-env-monitor renders native MathML with zero KaTeX assets, overflow, CSP, or axe issues", async ({
  page,
}) => {
  await installCspObserver(page);

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      const katexAssetRequests: string[] = [];

      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ colorScheme: theme });

      const monitor = attachRuntimeMonitors(page);
      const onRequest = (req: { url: () => string }) => {
        if (/katex/i.test(req.url())) {
          katexAssetRequests.push(req.url());
        }
      };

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
            visibleAnnotations,
          };
        });

        expect(mathMetrics.blockCount).toBe(2);
        expect(mathMetrics.displayRegionCount).toBe(2);
        expect(mathMetrics.displayRegionsValid).toBe(true);
        expect(mathMetrics.totalCount).toBeGreaterThanOrEqual(10);
        expect(mathMetrics.renderedCount).toBe(mathMetrics.totalCount);
        expect(mathMetrics.visibleAnnotations).toEqual([]);
        await expectNoHorizontalOverflow(
          page,
          `Horizontal overflow on /projects/stm32-env-monitor at ${viewport.width}x${viewport.height} (${theme})`,
        );

        expect(
          katexAssetRequests,
          `Unexpected KaTeX asset requests on /projects/stm32-env-monitor (${viewport.name}, ${theme})`,
        ).toEqual([]);

        await monitor.assertClean();

        await expectNoAxeViolations(page, {
          label: `Axe violations on /projects/stm32-env-monitor (${viewport.name}, ${theme})`,
        });
      } finally {
        monitor.detach();
        page.off("request", onRequest);
      }
    }
  }
});

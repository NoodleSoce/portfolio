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
    const sunIcon = toggle.locator('[data-theme-icon="sun"]');
    const moonIcon = toggle.locator('[data-theme-icon="moon"]');

    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(toggle).toHaveAttribute("aria-label", "Light or Dark theme");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(label).toHaveText("LIGHT");
    await expect(sunIcon).toBeVisible();
    await expect(moonIcon).toBeHidden();

    await toggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(toggle).toHaveAttribute("aria-label", "Light or Dark theme");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(label).toHaveText("DARK");
    await expect(moonIcon).toBeVisible();
    await expect(sunIcon).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem("drafting-bench-theme"))).toBe("dark");

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(toggle).toHaveAttribute("aria-label", "Light or Dark theme");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(label).toHaveText("DARK");
    await expect(moonIcon).toBeVisible();
    await expect(sunIcon).toBeHidden();

    await toggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(toggle).toHaveAttribute("aria-label", "Light or Dark theme");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(label).toHaveText("LIGHT");
    await expect(sunIcon).toBeVisible();
    await expect(moonIcon).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem("drafting-bench-theme"))).toBe("light");

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(toggle).toHaveAttribute("aria-label", "Light or Dark theme");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(label).toHaveText("LIGHT");
    await expect(sunIcon).toBeVisible();
    await expect(moonIcon).toBeHidden();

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

test("project datasheets render archival Picture figures, muted video clip, and collapsible verbatim main.c viewer cleanly", async ({
  page,
  request,
}) => {
  await installCspObserver(page);

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ colorScheme: theme });
      const monitor = attachRuntimeMonitors(page);

      try {
        // 1. STM32 datasheet: FIG 01 <Picture> + collapsed-by-default main.c viewer
        await page.goto("/projects/stm32-env-monitor", { waitUntil: "networkidle" });
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

        const stm32Fig = page.locator("figure.archival-figure").filter({ hasText: "FIG 01 //" });
        await expect(stm32Fig).toHaveCount(1);
        await expect(stm32Fig.locator('picture source[type="image/avif"]')).toHaveCount(1);
        await expect(stm32Fig.locator('picture source[type="image/webp"]')).toHaveCount(1);
        await stm32Fig.locator("picture img").scrollIntoViewIfNeeded();
        await expect
          .poll(() =>
            stm32Fig.locator("picture img").evaluate((el) => {
              const img = el as HTMLImageElement;
              return img.complete && img.naturalWidth > 0;
            }),
          )
          .toBe(true);

        const viewer = page.locator("[data-firmware-viewer]");
        const summary = viewer.locator("summary");
        await expect(viewer).toHaveJSProperty("open", false);
        await expect(summary).toContainText("firmware/stm32-env-monitor/main.c");
        await expect(summary).toContainText("205 lines");
        const summaryBox = await summary.boundingBox();
        expect(summaryBox).not.toBeNull();
        expect(summaryBox?.height ?? 0).toBeGreaterThanOrEqual(44);

        await summary.focus();
        await page.keyboard.press("Enter");
        await expect(viewer).toHaveJSProperty("open", true);
        const codeEl = viewer.locator("pre code");
        await expect(codeEl).toBeVisible();
        await expect(codeEl).toContainText("RCC->AHB2ENR |= 5UL;");
        await expect(codeEl).toContainText("ADC1_Init(0, 1, 6);");
        await expect(codeEl).toContainText("Delay(500);");

        await expectNoHorizontalOverflow(
          page,
          `Horizontal overflow on /projects/stm32-env-monitor expanded viewer (${viewport.name}, ${theme})`,
        );
        await expectNoAxeViolations(page, {
          label: `Axe violations on /projects/stm32-env-monitor expanded viewer (${viewport.name}, ${theme})`,
        });

        // 2. Robot car datasheet: FIG 01 <Picture> + FIG 02 muted non-autoplaying <video>
        await page.goto("/projects/robot-car", { waitUntil: "networkidle" });
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

        const robotFig = page.locator("figure.archival-figure").filter({ hasText: "FIG 01 //" });
        await expect(robotFig).toHaveCount(1);
        await expect(robotFig.locator('picture source[type="image/avif"]')).toHaveCount(1);
        await expect(robotFig.locator('picture source[type="image/webp"]')).toHaveCount(1);
        await robotFig.locator("picture img").scrollIntoViewIfNeeded();
        await expect
          .poll(() =>
            robotFig.locator("picture img").evaluate((el) => {
              const img = el as HTMLImageElement;
              return img.complete && img.naturalWidth > 0;
            }),
          )
          .toBe(true);

        const videoFig = page.locator("figure.archival-figure").filter({ hasText: "FIG 02 //" });
        await expect(videoFig).toHaveCount(1);
        const video = videoFig.locator("video");
        await expect(video).toHaveJSProperty("controls", true);
        await expect(video).toHaveJSProperty("muted", true);
        await expect(video).toHaveJSProperty("autoplay", false);
        await expect(video).toHaveAttribute("playsinline", "");
        await expect(video).toHaveAttribute("preload", "none");
        const posterAttr = (await video.getAttribute("poster")) ?? "";
        expect(posterAttr).not.toBe("");

        const posterRes = await request.get(posterAttr);
        expect(posterRes.status(), `Expected HTTP 200 for poster ${posterAttr}`).toBe(200);

        const webmSrc =
          (await video.locator('source[type="video/webm"]').getAttribute("src")) ?? "";
        const mp4Src = (await video.locator('source[type="video/mp4"]').getAttribute("src")) ?? "";
        expect(webmSrc).toBe("/media/robot-car-run.webm");
        expect(mp4Src).toBe("/media/robot-car-run.mp4");
        expect((await request.head(webmSrc)).status()).toBe(200);
        expect((await request.head(mp4Src)).status()).toBe(200);

        await expectNoHorizontalOverflow(
          page,
          `Horizontal overflow on /projects/robot-car media (${viewport.name}, ${theme})`,
        );
        await expectNoAxeViolations(page, {
          label: `Axe violations on /projects/robot-car media (${viewport.name}, ${theme})`,
        });

        await monitor.assertClean(`on datasheet media (${viewport.name}, ${theme})`);
      } finally {
        monitor.detach();
      }
    }
  }
});

test("projects index cards carry domain accents, hardware thumbnails, and canonical order with ProjectPager navigation", async ({
  page,
}) => {
  const expectedOrder = [
    {
      route: "/projects/stm32-env-monitor",
      prevHref: null,
      nextHref: "/projects/robot-car",
      nextHue: "38",
    },
    {
      route: "/projects/robot-car",
      prevHref: "/projects/stm32-env-monitor",
      prevHue: "178",
      nextHref: "/projects/debian-home-server",
      nextHue: "235",
    },
    {
      route: "/projects/debian-home-server",
      prevHref: "/projects/robot-car",
      prevHue: "38",
      nextHref: null,
    },
  ] as const;

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/projects", { waitUntil: "networkidle" });

    const cardAudit = await page.locator("article.domain-scope").evaluateAll((nodes) =>
      nodes.map((node) => ({
        href: node.querySelector("a")?.getAttribute("href") ?? "",
        hue: getComputedStyle(node).getPropertyValue("--domain-hue").trim(),
        layout: node.getAttribute("data-card-layout"),
        featuredLabel: /\bFEATURED\b/.test(node.textContent ?? ""),
        hasPicture: node.querySelector("picture") !== null,
      })),
    );
    expect(cardAudit).toEqual([
      {
        href: "/projects/stm32-env-monitor",
        hue: "178",
        layout: "lead",
        featuredLabel: false,
        hasPicture: true,
      },
      {
        href: "/projects/robot-car",
        hue: "38",
        layout: "default",
        featuredLabel: false,
        hasPicture: true,
      },
      {
        href: "/projects/debian-home-server",
        hue: "235",
        layout: "default",
        featuredLabel: false,
        hasPicture: false,
      },
    ]);

    // Editorial grid: lead build spans the full row; the remaining two share the next row (no orphan)
    const cardBoxes = await page.locator("article.domain-scope").evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return { top: Math.round(rect.top), width: rect.width };
      }),
    );
    const [leadBox, robotBox, debianBox] = cardBoxes;
    expect(leadBox && robotBox && debianBox).toBeTruthy();
    if (leadBox && robotBox && debianBox) {
      if (viewport.width >= 768) {
        expect(leadBox.width).toBeGreaterThan(robotBox.width * 1.8);
        expect(robotBox.top).toBe(debianBox.top);
        expect(Math.abs(robotBox.width - debianBox.width)).toBeLessThanOrEqual(1);
      } else {
        expect(Math.abs(leadBox.width - robotBox.width)).toBeLessThanOrEqual(1);
        expect(debianBox.top).toBeGreaterThan(robotBox.top);
      }
    }

    for (const [href, expectedExt] of [
      ["/projects/stm32-env-monitor", /\.png$/i],
      ["/projects/robot-car", /\.jpe?g$/i],
    ] as const) {
      const card = page
        .locator("article.domain-scope")
        .filter({ has: page.locator(`a[href="${href}"]`) });
      await expect(card.locator('picture source[type="image/avif"]')).toHaveCount(1);
      await expect(card.locator('picture source[type="image/webp"]')).toHaveCount(1);
      const img = card.locator("picture img");
      await expect(img).toHaveAttribute("src", expectedExt);
      await img.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          img.evaluate((el) => {
            const image = el as HTMLImageElement;
            return image.complete && image.naturalWidth > 0;
          }),
        )
        .toBe(true);
    }

    await expectNoHorizontalOverflow(page, `Horizontal overflow on /projects (${viewport.name})`);

    for (const item of expectedOrder) {
      await page.goto(item.route, { waitUntil: "networkidle" });
      const pager = page.locator('nav[aria-label="Project navigation"]');
      await expect(pager).toHaveCount(1);

      const links = pager.locator("a");
      const expectedCount = (item.prevHref ? 1 : 0) + (item.nextHref ? 1 : 0);
      await expect(links).toHaveCount(expectedCount);

      if (item.prevHref) {
        const prevLink = pager.locator(`a[href="${item.prevHref}"]`);
        await expect(prevLink).toBeVisible();
        await expect(prevLink).toContainText("Previous");
        const prevHue = await prevLink.evaluate((el) =>
          getComputedStyle(el).getPropertyValue("--domain-hue").trim(),
        );
        expect(prevHue).toBe(item.prevHue);
      }

      if (item.nextHref) {
        const nextLink = pager.locator(`a[href="${item.nextHref}"]`);
        await expect(nextLink).toBeVisible();
        await expect(nextLink).toContainText("Next");
        const nextHue = await nextLink.evaluate((el) =>
          getComputedStyle(el).getPropertyValue("--domain-hue").trim(),
        );
        expect(nextHue).toBe(item.nextHue);
      }

      const sizes = await links.evaluateAll((nodes) =>
        nodes.map((el) => {
          const rect = el.getBoundingClientRect();
          return { w: rect.width, h: rect.height };
        }),
      );
      for (const size of sizes) {
        expect(size.w).toBeGreaterThanOrEqual(44);
        expect(size.h).toBeGreaterThanOrEqual(44);
      }

      await expectNoHorizontalOverflow(
        page,
        `Horizontal overflow in ProjectPager on ${item.route} (${viewport.name})`,
      );
    }
  }
});

test("project datasheets render Source Repository links with noopener noreferrer and 44px touch targets when repoUrl is set", async ({
  page,
}) => {
  const expectedRepos = [
    {
      route: "/projects/stm32-env-monitor",
      href: "https://github.com/NoodleSoce/portfolio/blob/main/firmware/stm32-env-monitor/main.c",
    },
    {
      route: "/projects/robot-car",
      href: "https://github.com/NoodleSoce/portfolio/tree/main/src/scripts/robot-car-sim",
    },
    {
      route: "/projects/debian-home-server",
      href: null,
    },
  ] as const;

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });

    for (const item of expectedRepos) {
      await page.goto(item.route, { waitUntil: "networkidle" });
      const repoLink = page.getByRole("link", { name: "Source Repository" });

      if (item.href === null) {
        await expect(repoLink).toHaveCount(0);
        continue;
      }

      await expect(repoLink).toHaveCount(1);
      await expect(repoLink).toBeVisible();
      await expect(repoLink).toHaveAttribute("href", item.href);
      await expect(repoLink).toHaveAttribute("target", "_blank");
      await expect(repoLink).toHaveAttribute("rel", "noopener noreferrer");

      const box = await repoLink.boundingBox();
      expect(box, `Expected Source Repository bounding box on ${item.route}`).not.toBeNull();
      expect(
        box?.width ?? 0,
        `Source Repository width < 44px on ${item.route} (${viewport.name})`,
      ).toBeGreaterThanOrEqual(44);
      expect(
        box?.height ?? 0,
        `Source Repository height < 44px on ${item.route} (${viewport.name})`,
      ).toBeGreaterThanOrEqual(44);
    }
  }
});

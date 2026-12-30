import { expect, test } from "@playwright/test";
import {
  attachRuntimeMonitors,
  DESKTOP_FIT_VIEWPORTS,
  expectFitsDesktopViewport,
  expectNoAxeViolations,
  expectNoHorizontalOverflow,
  installCspObserver,
  THEMES,
  VIEWPORTS,
  waitForAnimationFrame,
} from "./helpers";

test("labs STM32 bench keeps full presets, quick-pick selector, and collapsed inspector", async ({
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
    const inspector = bench.locator("[data-inspector-details]");
    await expect(inspector).toHaveJSProperty("open", false);

    await bench.locator('[data-preset="rh-30-edge"]').click();
    await expect(bench.locator("[data-lcd-screen]")).toHaveAttribute("data-row1", /Low/);

    // Proteus presets lay out in balanced rows (no orphan button on its own line)
    const presetRowCounts = await bench.locator("[data-preset]").evaluateAll((nodes) => {
      const rows = new Map<number, number>();
      for (const node of nodes) {
        const top = Math.round(node.getBoundingClientRect().top);
        rows.set(top, (rows.get(top) ?? 0) + 1);
      }
      return [...rows.values()];
    });
    expect(new Set(presetRowCounts).size).toBe(1);

    // GPIOA LED boolean conditions render in full (never ellipsis-truncated)
    const ledRules = bench.locator("[data-led-rule]");
    await expect(ledRules).toHaveCount(4);
    const clippedRules = await ledRules.evaluateAll((nodes) =>
      nodes
        .filter(
          (node) =>
            getComputedStyle(node).textOverflow === "ellipsis" ||
            node.scrollWidth > node.clientWidth + 1,
        )
        .map((node) => node.textContent),
    );
    expect(clippedRules).toEqual([]);

    await expectNoHorizontalOverflow(
      page,
      `Horizontal overflow on /labs/stm32-env-monitor at ${viewport.width}x${viewport.height}`,
    );

    const summary = inspector.locator("summary");
    const summaryBox = await summary.boundingBox();
    expect(summaryBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await summary.click();
    await expect(inspector).toHaveJSProperty("open", true);
    await expectNoHorizontalOverflow(
      page,
      `Horizontal overflow on /labs/stm32-env-monitor expanded inspector at ${viewport.width}x${viewport.height}`,
    );
    await expectNoAxeViolations(page, {
      label: `Axe violations on /labs/stm32-env-monitor expanded inspector (${viewport.name})`,
    });
  }

  // Desktop 1-screen viewport fit check at 1440x900 and 1280x800 (Light + Dark)
  for (const vp of DESKTOP_FIT_VIEWPORTS) {
    for (const theme of THEMES) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
      await page.goto("/labs/stm32-env-monitor", { waitUntil: "networkidle" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

      const bench = page.locator("[data-stm32-bench]");
      await expect(bench.locator("[data-bench-status]")).toHaveAttribute("data-state", "ready");
      await expectFitsDesktopViewport(page, bench, {
        label: `stm32 cockpit (${vp.name}, ${theme})`,
      });

      const fit = await page.evaluate(() => {
        const el = document.querySelector("[data-stm32-bench]");
        const rect = el?.getBoundingClientRect();
        return {
          scrollY: window.scrollY,
          innerHeight: window.innerHeight,
          benchBottom: rect?.bottom ?? Infinity,
        };
      });
      expect(fit.scrollY).toBe(0);
      expect(
        fit.benchBottom,
        `STM32 cockpit bottom (${Math.round(fit.benchBottom)}px) exceeds ${vp.width}x${vp.height} fold`,
      ).toBeLessThanOrEqual(fit.innerHeight + 2);
    }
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

    // Detailed physics telemetry drawer defaults to collapsed while summary row stays live
    const telemetryDrawer = bench.locator("[data-telemetry-details]");
    await expect(telemetryDrawer).toHaveJSProperty("open", false);

    // Step +0.1 s resets from completed state and advances cleanly by 0.10 s
    await bench.locator('[data-action="step"]').click();
    await expect(bench.locator('[data-summary="cl-t"]')).toHaveText("0.10 s");
    await expect(bench.locator('[data-hud="cl-t"]')).toHaveText("0.10 s");

    // Expanding/collapsing telemetry drawer preserves [data-hud="cl-t"] and passes overflow + axe
    const telemetrySummary = telemetryDrawer.locator("summary");
    const telemetrySummaryBox = await telemetrySummary.boundingBox();
    expect(telemetrySummaryBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await telemetrySummary.click();
    await expect(telemetryDrawer).toHaveJSProperty("open", true);
    await expect(bench.locator('[data-hud="cl-t"]')).toBeVisible();
    await expect(bench.locator('[data-hud="cl-t"]')).toHaveText("0.10 s");

    // Plain-English telemetry bar and HUD labels (no raw math symbols)
    const rawTelemetryText = (await telemetryDrawer.textContent()) ?? "";
    for (const forbidden of ["v_hat", "ψ_hat", "α_r", "Kp", "t1=", "t2=", "δ_cmd", "e_y"]) {
      expect(
        rawTelemetryText,
        `Unexpected raw math token "${forbidden}" in RobotCarBench`,
      ).not.toContain(forbidden);
    }
    await expect(bench.locator("[data-ol-cal]")).toContainText("Timed Turn Window:");

    await expectNoHorizontalOverflow(
      page,
      `Horizontal overflow on /labs/robot-car-sim expanded telemetry at ${viewport.width}x${viewport.height}`,
    );
    await expectNoAxeViolations(page, {
      label: `Axe violations on /labs/robot-car-sim expanded telemetry (${viewport.name})`,
    });
    await telemetrySummary.click();
    await expect(telemetryDrawer).toHaveJSProperty("open", false);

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

    await expectNoHorizontalOverflow(
      page,
      `Horizontal overflow on /labs/robot-car-sim at ${viewport.width}x${viewport.height}`,
    );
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

  // Desktop 1-screen viewport fit check at 1440x900 and 1280x800 (Light + Dark)
  for (const vp of DESKTOP_FIT_VIEWPORTS) {
    for (const theme of THEMES) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
      await page.goto("/labs/robot-car-sim", { waitUntil: "networkidle" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

      const rcBench = page.locator("[data-robot-car-bench]");
      await expect(rcBench).toHaveAttribute("data-sim-state", "ready");
      await expectFitsDesktopViewport(page, rcBench, {
        label: `robot-car cockpit (${vp.name}, ${theme})`,
      });

      const fit = await page.evaluate(() => {
        const el = document.querySelector("[data-robot-car-bench]");
        const rect = el?.getBoundingClientRect();
        return {
          scrollY: window.scrollY,
          innerHeight: window.innerHeight,
          benchBottom: rect?.bottom ?? Infinity,
        };
      });
      expect(fit.scrollY).toBe(0);
      expect(
        fit.benchBottom,
        `Robot car cockpit bottom (${Math.round(fit.benchBottom)}px) exceeds ${vp.width}x${vp.height} fold`,
      ).toBeLessThanOrEqual(fit.innerHeight + 2);
    }
  }
});

test("project page /projects/robot-car embeds RobotCarBench cleanly across viewports and themes", async ({
  page,
}) => {
  await installCspObserver(page);

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      const monitor = attachRuntimeMonitors(page);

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

        await expectNoHorizontalOverflow(
          page,
          `Horizontal overflow on /projects/robot-car at ${viewport.width}x${viewport.height} (${theme})`,
        );

        await monitor.assertClean("on /projects/robot-car");
      } finally {
        monitor.detach();
      }
    }
  }

  // Normal motion at top of /projects/robot-car: embedded bench starts off-screen without advancing rAF frames,
  // then begins stepping only once scrolled into view.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  const monitor = attachRuntimeMonitors(page);
  try {
    await page.goto("/projects/robot-car", { waitUntil: "networkidle" });
    const bench = page.locator("[data-robot-car-bench]");
    await expect(bench).toHaveAttribute("data-sim-state", "ready");
    await expect(bench.locator('[data-hud="cl-t"]')).toHaveText("0.00 s");

    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          window.setTimeout(() => resolve(), 250);
        }),
    );
    await expect(bench.locator('[data-hud="cl-t"]')).toHaveText("0.00 s");

    await bench.scrollIntoViewIfNeeded();
    await expect
      .poll(async () =>
        Number.parseFloat((await bench.locator('[data-hud="cl-t"]').textContent()) ?? "0"),
      )
      .toBeGreaterThan(0);

    await monitor.assertClean("on /projects/robot-car off-screen rAF guard");
  } finally {
    monitor.detach();
  }
});

test("labs routes share unified h1 scale/padding and carry per-domain accent tokens", async ({
  page,
}) => {
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });

    // /labs cards each carry their domain accent scope
    await page.goto("/labs", { waitUntil: "networkidle" });
    const labCardHues = await page.locator("article.domain-scope").evaluateAll((nodes) =>
      nodes.map((node) => ({
        href: node.querySelector("a")?.getAttribute("href") ?? "",
        hue: getComputedStyle(node).getPropertyValue("--domain-hue").trim(),
      })),
    );
    expect(labCardHues).toEqual([
      { href: "/labs/stm32-env-monitor", hue: "178" },
      { href: "/labs/robot-car-sim", hue: "38" },
      { href: "/labs/debian-home-server", hue: "235" },
    ]);

    const measureHeaderMetrics = async (route: string) => {
      await page.goto(route, { waitUntil: "networkidle" });
      return page.evaluate(() => {
        const h1 = document.querySelector("h1");
        const container = h1?.closest(".bench-container");
        const scopedRoot = h1?.closest(".domain-scope");
        const h1Style = h1 ? getComputedStyle(h1) : null;
        const containerStyle = container ? getComputedStyle(container) : null;
        return {
          domainHue: scopedRoot
            ? getComputedStyle(scopedRoot).getPropertyValue("--domain-hue").trim()
            : "",
          h1FontSize: h1Style?.fontSize ?? "",
          h1LineHeight: h1Style?.lineHeight ?? "",
          h1FontWeight: h1Style?.fontWeight ?? "",
          padTop: containerStyle?.paddingTop ?? "",
          padBottom: containerStyle?.paddingBottom ?? "",
          padLeft: containerStyle?.paddingLeft ?? "",
          padRight: containerStyle?.paddingRight ?? "",
        };
      });
    };

    const indexMetrics = await measureHeaderMetrics("/labs");
    const stm32Metrics = await measureHeaderMetrics("/labs/stm32-env-monitor");
    const robotMetrics = await measureHeaderMetrics("/labs/robot-car-sim");
    const debianMetrics = await measureHeaderMetrics("/labs/debian-home-server");

    expect(stm32Metrics.domainHue).toBe("178");
    expect(robotMetrics.domainHue).toBe("38");
    expect(debianMetrics.domainHue).toBe("235");

    // All three /labs/* routes share identical compact 1-screen cockpit header scale and padding
    for (const metrics of [stm32Metrics, robotMetrics, debianMetrics]) {
      expect(metrics.h1FontSize).toBe(debianMetrics.h1FontSize);
      expect(metrics.h1LineHeight).toBe(debianMetrics.h1LineHeight);
      expect(metrics.h1FontWeight).toBe(indexMetrics.h1FontWeight);
      expect(metrics.padTop).toBe(debianMetrics.padTop);
      expect(metrics.padBottom).toBe(debianMetrics.padBottom);
      expect(metrics.padLeft).toBe(indexMetrics.padLeft);
      expect(metrics.padRight).toBe(indexMetrics.padRight);
    }
  }
});

test("debian home server lab fits 1 desktop viewport, animates packet dot, docks inspector in view, and passes all scenarios/toggles/a11y/CSP", async ({
  page,
}) => {
  await installCspObserver(page);

  // Desktop 1-screen cockpit ergonomics at 1440x900 and 1280x800 (Light + Dark, normal motion)
  for (const vp of DESKTOP_FIT_VIEWPORTS) {
    for (const theme of THEMES) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
      const monitor = attachRuntimeMonitors(page);

      try {
        await page.goto("/labs/debian-home-server", { waitUntil: "networkidle" });
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

        const bench = page.locator("[data-debian-server-bench]");
        await expect(bench).toHaveCount(1);
        await expect(bench).toHaveAttribute("data-bench-state", "ready");
        await expect(bench).toHaveAttribute("data-reduced-motion", "false");

        // Full cockpit fits cleanly in 1 desktop viewport with zero vertical scrolling needed
        await expectFitsDesktopViewport(page, bench, {
          label: `debian cockpit (${vp.name}, ${theme})`,
        });

        const fitMetrics = await page.evaluate(() => {
          const header = document.querySelector("header[data-site-header]");
          const benchEl = document.querySelector("[data-debian-server-bench]");
          const shell = document.querySelector("[data-topology-shell]");
          const svg = document.querySelector("[data-topology-svg]");
          const inspector = document.querySelector("[data-node-inspector]");
          if (!header || !benchEl || !shell || !svg || !inspector) return null;
          const headerRect = header.getBoundingClientRect();
          const benchRect = benchEl.getBoundingClientRect();
          const shellRect = shell.getBoundingClientRect();
          const svgRect = svg.getBoundingClientRect();
          const inspRect = inspector.getBoundingClientRect();
          return {
            innerWidth: window.innerWidth,
            innerHeight: window.innerHeight,
            scrollY: window.scrollY,
            headerBottom: headerRect.bottom,
            benchTop: benchRect.top,
            benchBottom: benchRect.bottom,
            shellScrollOverflow: shell.scrollWidth - shell.clientWidth,
            svgFitsShell:
              svgRect.left >= shellRect.left - 1 &&
              svgRect.right <= shellRect.right + 1 &&
              svgRect.width > 500,
            inspTop: inspRect.top,
            inspBottom: inspRect.bottom,
            inspLeft: inspRect.left,
            inspRight: inspRect.right,
            inspRightOfSvg: inspRect.left >= shellRect.right - 2,
          };
        });

        expect(fitMetrics).not.toBeNull();
        if (fitMetrics) {
          expect(fitMetrics.scrollY).toBe(0);
          expect(
            fitMetrics.benchBottom,
            `Debian cockpit bottom (${Math.round(fitMetrics.benchBottom)}px) exceeds ${vp.width}x${vp.height} fold`,
          ).toBeLessThanOrEqual(fitMetrics.innerHeight + 2);
          expect(
            fitMetrics.shellScrollOverflow,
            `SVG shell has horizontal scrollbar at ${vp.name}`,
          ).toBeLessThanOrEqual(1);
          expect(fitMetrics.svgFitsShell, `SVG clipped horizontally at ${vp.name}`).toBe(true);
          expect(
            fitMetrics.inspRightOfSvg,
            `Node Inspector must dock beside topology SVG at ${vp.name}`,
          ).toBe(true);
          expect(fitMetrics.inspTop).toBeGreaterThanOrEqual(fitMetrics.headerBottom - 1);
          expect(
            fitMetrics.inspBottom,
            `Node Inspector bottom (${Math.round(fitMetrics.inspBottom)}px) falls outside ${vp.name} viewport`,
          ).toBeLessThanOrEqual(fitMetrics.innerHeight + 1);
          expect(fitMetrics.inspRight).toBeLessThanOrEqual(fitMetrics.innerWidth + 1);
        }

        // Animated moving packet dot is visible and actively travels along active hops
        const packetGroup = bench.locator("[data-packet-group]");
        const packetDot = bench.locator("[data-packet-dot]");
        await expect(packetGroup).toHaveAttribute("visibility", "visible");
        await expect(bench.locator("[data-packet-endpoint]")).toHaveAttribute(
          "visibility",
          "hidden",
        );

        const posA = await packetDot.evaluate((el) => ({
          cx: el.getAttribute("cx"),
          cy: el.getAttribute("cy"),
        }));
        await expect
          .poll(async () => {
            await waitForAnimationFrame(page);
            const posB = await packetDot.evaluate((el) => ({
              cx: el.getAttribute("cx"),
              cy: el.getAttribute("cy"),
            }));
            return posB.cx !== posA.cx || posB.cy !== posA.cy;
          })
          .toBe(true);

        // Clicking an SVG node updates side-docked Node Inspector immediately without scrolling
        await bench.locator('[data-node-id="caddy"]').click();
        await expect(bench.locator("[data-inspect-label]")).toHaveText("Caddy");
        expect(await page.evaluate(() => window.scrollY)).toBe(0);

        await monitor.assertClean(`on /labs/debian-home-server desktop fit (${vp.name}, ${theme})`);
      } finally {
        monitor.detach();
      }
    }
  }

  // Full functional, reduced-motion, keyboard, drawer, overflow, and axe coverage across desktop + mobile
  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      const monitor = attachRuntimeMonitors(page);

      try {
        await page.goto("/labs/debian-home-server", { waitUntil: "networkidle" });
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

        const bench = page.locator("[data-debian-server-bench]");
        await expect(bench).toHaveCount(1);
        await expect(bench).toHaveAttribute("data-bench-state", "ready");
        await expect(bench).toHaveAttribute("data-reduced-motion", "true");
        await expect(bench.locator("[data-bench-status]")).toHaveAttribute("data-state", "ready");
        await expect(bench).toContainText("MODELED ARCHITECTURE · LIVE TELEMETRY TBD");

        // Under prefers-reduced-motion: reduce, animated packet hides and static endpoint renders
        await expect(bench.locator("[data-packet-group]")).toHaveAttribute("visibility", "hidden");
        await expect(bench.locator("[data-packet-endpoint]")).toHaveAttribute(
          "visibility",
          "visible",
        );

        // All 5 scenario buttons + 3 toggles + 15 topology nodes render cleanly
        await expect(bench.locator("[data-scenario-btn]")).toHaveCount(5);
        await expect(bench.locator("[data-toggle]")).toHaveCount(3);
        await expect(bench.locator("[data-node-id]")).toHaveCount(15);

        // Scenario 2: CrowdSec Block vs. Bypass
        await bench.locator('[data-scenario-btn="crowdsec-block"]').click();
        await expect(bench).toHaveAttribute("data-scenario", "crowdsec-block");
        await expect(bench.locator("[data-outcome-badge]")).toContainText("403");
        await expect(bench.locator('[data-node-id="authelia"]')).toHaveAttribute(
          "data-status",
          "shielded",
        );

        await bench.locator('[data-toggle="crowdsec"]').click();
        await expect(bench.locator('[data-toggle="crowdsec"]')).toHaveAttribute(
          "aria-pressed",
          "false",
        );
        await expect(bench.locator('[data-node-id="crowdsec"]')).toHaveAttribute(
          "data-status",
          "bypassed",
        );
        await expect(bench.locator('[data-node-id="authelia"]')).toHaveAttribute(
          "data-status",
          "faulted",
        );
        await bench.locator('[data-toggle="crowdsec"]').click();

        // Scenario 3: Container Rollback
        await bench.locator('[data-scenario-btn="container-rollback"]').click();
        await expect(bench.locator("[data-outcome-badge]")).toContainText("ROLLED BACK");

        // Scenario 4: Log Flood 200M Cap vs. Uncapped Freeze
        await bench.locator('[data-scenario-btn="log-flood"]').click();
        await expect(bench.locator('[data-metric="ssd"]')).toContainText("200 MB");
        await expect(bench.locator("[data-telemetry-notice]")).toBeVisible();
        await expect(bench.locator("[data-telemetry-notice]")).toContainText("TBD");

        await bench.locator('[data-toggle="journald"]').click();
        await expect(bench.locator('[data-metric="ssd"]')).toContainText("100%");
        await expect(bench.locator('[data-node-id="journald"]')).toHaveAttribute(
          "data-status",
          "frozen",
        );
        await bench.locator('[data-toggle="journald"]').click();

        // Scenario 5: Power + LUKS Single-Node vs. Planned Pi 5 alert
        await bench.locator('[data-scenario-btn="power-luks"]').click();
        await expect(bench.locator('[data-metric="alert"]')).toContainText("Silent");
        await bench.locator('[data-toggle="pi5"]').click();
        await expect(bench.locator('[data-toggle="pi5"]')).toHaveAttribute("aria-pressed", "true");
        await expect(bench.locator('[data-metric="alert"]')).toContainText("ntfy");
        await expect(bench.locator('[data-node-id="pi5-monitor"]')).toHaveAttribute(
          "data-status",
          "alerting",
        );

        // Step navigation updates step counter & trace summary cleanly
        await bench.locator("[data-step-prev]").click();
        await expect(bench.locator("[data-step-counter]")).toContainText("3 / 4");
        await bench.locator("[data-step-next]").click();
        await expect(bench.locator("[data-step-counter]")).toContainText("4 / 4");

        // Keyboard node inspection via Enter updates Node Inspector cleanly
        const crowdsecNode = bench.locator('[data-node-id="crowdsec"]');
        await crowdsecNode.focus();
        await page.keyboard.press("Enter");
        await expect(crowdsecNode).toHaveAttribute("aria-current", "true");
        await expect(crowdsecNode).toHaveAttribute("data-selected", "true");
        await expect(bench.locator("[data-inspect-label]")).toHaveText("CrowdSec");

        // Collapsed assumptions drawer defaults closed, meets 44px hit area, and passes axe when open
        const drawer = bench.locator("[data-assumptions-details]");
        await expect(drawer).toHaveJSProperty("open", false);
        const drawerSummary = drawer.locator("summary");
        const summaryBox = await drawerSummary.boundingBox();
        expect(summaryBox?.height ?? 0).toBeGreaterThanOrEqual(44);

        await drawerSummary.click();
        await expect(drawer).toHaveJSProperty("open", true);

        await expectNoHorizontalOverflow(
          page,
          `Horizontal overflow on /labs/debian-home-server at ${viewport.width}x${viewport.height} (${theme})`,
        );
        await expectNoAxeViolations(page, {
          label: `Axe violations on /labs/debian-home-server (${viewport.name}, ${theme})`,
        });

        await monitor.assertClean(`on /labs/debian-home-server (${viewport.name}, ${theme})`);
      } finally {
        monitor.detach();
      }
    }
  }

  // Verify project datasheet /projects/debian-home-server links to the lab CTA cleanly
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await page.goto("/projects/debian-home-server", { waitUntil: "networkidle" });
  const labCta = page.getByRole("link", { name: /Open Server Architecture Lab/i });
  await expect(labCta).toHaveCount(1);
  await expect(labCta).toHaveAttribute("href", "/labs/debian-home-server");
  const ctaBox = await labCta.boundingBox();
  expect(ctaBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(page.locator("article")).toContainText("CrowdSec");
});

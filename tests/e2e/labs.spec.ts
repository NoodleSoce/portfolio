import { expect, test } from "@playwright/test";
import {
  attachRuntimeMonitors,
  expectNoHorizontalOverflow,
  installCspObserver,
  THEMES,
  VIEWPORTS,
} from "./helpers";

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

    await expectNoHorizontalOverflow(
      page,
      `Horizontal overflow on /labs/stm32-env-monitor at ${viewport.width}x${viewport.height}`,
    );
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
});

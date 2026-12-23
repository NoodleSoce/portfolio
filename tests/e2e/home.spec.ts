import { expect, test } from "@playwright/test";
import {
  attachRuntimeMonitors,
  expectNoAxeViolations,
  expectNoHorizontalOverflow,
  installCspObserver,
  THEMES,
  VIEWPORTS,
  waitForAnimationFrame,
} from "./helpers";

const ENGINE_CHUNK_PATTERN = /\/_astro\/engine\.[A-Za-z0-9_-]+\.js$/;
const HERO_ENTRY_PATTERN = /\/_astro\/WorkbenchHero\..+\.js$/;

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

test("homepage 3D business card supports top-right flip, drag-to-flip physics, keyboard flip, inert focus isolation, idle tilt, and reduced motion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await installCspObserver(page);
  const monitor = attachRuntimeMonitors(page);

  try {
    await page.goto("/", { waitUntil: "networkidle" });

    await expect(page.locator('section[aria-labelledby="on-this-site-heading"]')).toHaveCount(0);
    await expect(page.locator('section[aria-labelledby="engineering-card-heading"]')).toHaveCount(
      1,
    );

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
    await expect(
      frontFace.locator('a[href="https://portfolio.omarmaherh.workers.dev"]'),
    ).toHaveCount(1);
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
      expect(target.height, `Front target "${target.text}" height < 44px`).toBeGreaterThanOrEqual(
        44,
      );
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
        await waitForAnimationFrame(page);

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
      await waitForAnimationFrame(page);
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

    await monitor.assertClean();
  } finally {
    monitor.detach();
  }
});

test("homepage 3D business card passes axe with zero violations and zero overflow on both faces in Light and Dark at 1440px and 390px", async ({
  page,
}) => {
  await installCspObserver(page);

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
      const monitor = attachRuntimeMonitors(page);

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
        await expectNoHorizontalOverflow(
          page,
          `Horizontal overflow on front face at ${viewport.width}x${viewport.height} (${theme})`,
        );

        await expectNoAxeViolations(page, {
          label: `Front face axe violations (${viewport.name}, ${theme})`,
        });

        // Flip to back face and wait deterministically for spring settle & paint frame
        await flipBtn.click();
        await expect(card).toHaveAttribute("data-flipped", "true");
        await expect(card).toHaveAttribute("data-card-settled", "true");
        await expect(backFace).toBeVisible();
        await waitForAnimationFrame(page);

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
        await expectNoHorizontalOverflow(
          page,
          `Horizontal overflow on back face at ${viewport.width}x${viewport.height} (${theme})`,
        );

        await expectNoAxeViolations(page, {
          label: `Back face axe violations (${viewport.name}, ${theme})`,
        });

        await monitor.assertClean();
      } finally {
        monitor.detach();
      }
    }
  }
});

test("homepage Section 2 Work Selector supports filters, Pills/Grid views, live preview bar, 30/70 split, keyboard nav, and reduced motion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await installCspObserver(page);
  const monitor = attachRuntimeMonitors(page);

  try {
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
    await expect(robotPanel.locator('picture source[type="image/avif"]')).toHaveCount(1);
    await expect(robotPanel.locator('picture source[type="image/webp"]')).toHaveCount(1);
    await robotPanel.locator("picture img").scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        robotPanel.locator("picture img").evaluate((el) => {
          const img = el as HTMLImageElement;
          return img.complete && img.naturalWidth > 0;
        }),
      )
      .toBe(true);

    // Verify compositor-friendly layout switching (no grid-template-columns or column-gap transition)
    const workspaceTransition = await selector
      .locator(".ws-workspace")
      .evaluate((el) => getComputedStyle(el).transitionProperty);
    expect(workspaceTransition).not.toContain("grid-template-columns");
    expect(workspaceTransition).not.toContain("column-gap");

    // Verify Desktop 30/70 Hero Split layout geometry once state updates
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
    const debianPanel = selector.locator('[data-ws-panel="debian-home-server"]');
    await expect(debianPanel).toBeVisible();
    await expect(debianPanel.locator("picture")).toHaveCount(0);
    await expect(debianPanel.locator(".ws-schematic")).toHaveCount(1);

    await page.keyboard.press("Escape");
    await expect(selector).toHaveAttribute("data-ws-state", "list");
    await expect(selector).toHaveAttribute("data-ws-selected", "");
    await expect(item02).toBeFocused();

    // Clicking [<- Full List] collapses back to State A and restores focus to triggering item
    await item01.click();
    await expect(selector).toHaveAttribute("data-ws-state", "selected");
    const stm32Panel = selector.locator('[data-ws-panel="stm32-env-monitor"]');
    await expect(stm32Panel.locator('picture source[type="image/avif"]')).toHaveCount(1);
    await expect(stm32Panel.locator('picture source[type="image/webp"]')).toHaveCount(1);
    await stm32Panel.locator("picture img").scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        stm32Panel.locator("picture img").evaluate((el) => {
          const img = el as HTMLImageElement;
          return img.complete && img.naturalWidth > 0;
        }),
      )
      .toBe(true);
    await stm32Panel.locator("[data-ws-back]").click();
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

    await monitor.assertClean();
  } finally {
    monitor.detach();
  }
});

test("homepage Section 2 Work Selector passes axe, touch-target, mobile sheet, and overflow checks in Light and Dark at 1440px and 390px", async ({
  page,
}) => {
  await installCspObserver(page);

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      const monitor = attachRuntimeMonitors(page);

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
          await waitForAnimationFrame(page);

          await expectNoHorizontalOverflow(
            page,
            `Horizontal overflow in WorkSelector (${phase}, ${viewport.name}, ${theme})`,
          );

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

          await expectNoAxeViolations(page, {
            include: '[data-home-section="work-selector"]',
            label: `Axe violations in WorkSelector (${phase}, ${viewport.name}, ${theme})`,
          });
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

        await monitor.assertClean();
      } finally {
        monitor.detach();
      }
    }
  }
});

test("homepage Section 1 3D Workbench Hero supports perimeter prop inspection, keyboard nav, reduced motion, mobile 2x2 grid, and zero axe violations", async ({
  page,
}) => {
  await installCspObserver(page);

  // 1. Desktop (1440x900) Light & Dark: canvas geometry, zero overlap, click & keyboard inspect, axe
  for (const theme of THEMES) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
    const monitor = attachRuntimeMonitors(page);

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
      expect(canvasMetrics.cssH).toBeGreaterThanOrEqual(820);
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
      await expectNoAxeViolations(page, { include: '[data-home-section="workbench-hero"]' });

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
      await expectNoAxeViolations(page, { include: '[data-home-section="workbench-hero"]' });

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
      await waitForAnimationFrame(page);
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

      await monitor.assertClean();
    } finally {
      monitor.detach();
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

    await expectNoHorizontalOverflow(page);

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

    await expectNoHorizontalOverflow(page);

    await expectNoAxeViolations(page, { include: '[data-home-section="workbench-hero"]' });

    await hero.locator('[data-wb-detail="stm32-env-monitor"] [data-wb-close]').click();
    await expect(hero).toHaveAttribute("data-wb-inspecting", "false");
  }
});

test("homepage keeps navbar visible at load, renders Hero CTAs, provides opt-in desktop Snap toggle (default OFF), and leaves inner routes unchanged", async ({
  page,
}) => {
  await installCspObserver(page);
  const monitor = attachRuntimeMonitors(page);

  try {
    // 1. Desktop (1440x900) normal motion: navbar visible at y=0, Hero CTAs clear header, Snap defaults OFF
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
    await page.goto("/", { waitUntil: "networkidle" });
    await page.evaluate(() => localStorage.removeItem("drafting-bench-snap"));
    await page.reload({ waitUntil: "networkidle" });

    const header = page.locator("header[data-site-header]");
    const hero = page.locator("[data-workbench-hero]");
    const snapToggle = header.locator("[data-snap-toggle]");
    const snapLabel = snapToggle.locator("[data-snap-label]");
    const cvCta = hero.locator('[data-wb-ctas] a[href="/omar-hamdan-cv.pdf"]');
    const labsCta = hero.locator('[data-wb-ctas] a[href="#selected-work"]');

    await expect(hero).toHaveAttribute("data-wb-state", "ready");
    await expect(header).toBeVisible();
    await expect(header).not.toHaveAttribute("data-hide-at-top");
    await expect(header).toHaveJSProperty("inert", false);
    await expect(header).not.toHaveAttribute("aria-hidden", "true");
    await expect.poll(async () => Math.round((await header.boundingBox())?.y ?? -999)).toBe(0);

    // Hero clears the visible header cleanly and fits within 1440x900 with zero overflow
    const [desktopHeaderBox, desktopHeroBox, desktopCueBox] = await Promise.all([
      header.boundingBox(),
      hero.boundingBox(),
      hero.locator("[data-wb-scroll-cue]").boundingBox(),
    ]);
    expect(desktopHeaderBox).not.toBeNull();
    expect(desktopHeroBox).not.toBeNull();
    expect(desktopCueBox).not.toBeNull();
    if (desktopHeaderBox && desktopHeroBox && desktopCueBox) {
      expect(desktopHeroBox.y).toBeGreaterThanOrEqual(
        desktopHeaderBox.y + desktopHeaderBox.height - 1,
      );
      expect(desktopCueBox.y + desktopCueBox.height).toBeLessThanOrEqual(905);
    }
    await expectNoHorizontalOverflow(page, "Horizontal overflow on / at 1440x900");

    // Both Hero CTAs visible above the fold, >= 44px hit height, accurate hrefs, unaffected by canvas
    await expect(cvCta).toBeVisible();
    await expect(cvCta).toContainText("Open 1-Page CV");
    await expect(labsCta).toBeVisible();
    await expect(labsCta).toContainText("Explore Live Labs");
    const ctaMetrics = await hero.evaluate((root) =>
      Array.from(root.querySelectorAll<HTMLAnchorElement>("[data-wb-ctas] a")).map((a) => {
        const rect = a.getBoundingClientRect();
        const midX = rect.left + rect.width * 0.5;
        const midY = rect.top + rect.height * 0.5;
        const hitEl = document.elementFromPoint(midX, midY);
        return {
          href: a.getAttribute("href"),
          w: rect.width,
          h: rect.height,
          bottom: rect.bottom,
          receivesPointer: Boolean(hitEl && a.contains(hitEl)),
        };
      }),
    );
    expect(ctaMetrics).toHaveLength(2);
    for (const cta of ctaMetrics) {
      expect(cta.w).toBeGreaterThanOrEqual(44);
      expect(cta.h).toBeGreaterThanOrEqual(44);
      expect(cta.bottom).toBeLessThanOrEqual(900);
      expect(cta.receivesPointer).toBe(true);
    }

    // Skip-to-content link remains first tab stop at top of DOM, followed by visible header nav
    await page.keyboard.press("Tab");
    await expect(page.locator("a.skip-link")).toBeFocused();
    await page.keyboard.press("Tab");
    const focusInHeader = await page.evaluate(() => {
      const hdr = document.querySelector("header[data-site-header]");
      return hdr ? hdr.contains(document.activeElement) : false;
    });
    expect(focusInHeader).toBe(true);

    // Snap defaults OFF on desktop (>= 44px hit target, >= 12px mono copy)
    await expect(snapToggle).toBeVisible();
    await expect(snapToggle).toHaveAttribute("aria-pressed", "false");
    await expect(snapToggle).toBeEnabled();
    await expect(snapLabel).toHaveText("Snap: OFF");
    const snapBtnMetrics = await snapToggle.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return {
        w: rect.width,
        h: rect.height,
        fontSize: Number.parseFloat(getComputedStyle(el).fontSize),
        snapType: getComputedStyle(document.documentElement).scrollSnapType,
      };
    });
    expect(snapBtnMetrics.w).toBeGreaterThanOrEqual(44);
    expect(snapBtnMetrics.h).toBeGreaterThanOrEqual(44);
    expect(snapBtnMetrics.fontSize).toBeGreaterThanOrEqual(12);
    expect(snapBtnMetrics.snapType).toBe("none");

    // Toggle Snap ON -> applies native scroll snap and persists across reload
    await snapToggle.click();
    await expect(snapToggle).toHaveAttribute("aria-pressed", "true");
    await expect(snapLabel).toHaveText("Snap: ON");
    expect(await page.evaluate(() => localStorage.getItem("drafting-bench-snap"))).toBe("on");

    const desktopSnapOn = await page.evaluate(() => ({
      type: getComputedStyle(document.documentElement).scrollSnapType,
      sectionStops: Array.from(document.querySelectorAll(".home-snap-section")).map((el) => ({
        id: el.id || el.getAttribute("data-home-section") || "",
        align: getComputedStyle(el).scrollSnapAlign,
        stop: getComputedStyle(el).scrollSnapStop,
      })),
    }));
    expect(desktopSnapOn.type).toContain("mandatory");
    expect(desktopSnapOn.type).toMatch(/^y\b/);
    expect(desktopSnapOn.sectionStops.length).toBeGreaterThanOrEqual(3);
    for (const sec of desktopSnapOn.sectionStops) {
      expect(sec.align, `Expected scroll-snap-align: start on ${sec.id}`).toBe("start");
      expect(sec.stop, `Expected scroll-snap-stop: always on ${sec.id}`).toBe("always");
    }

    await page.reload({ waitUntil: "networkidle" });
    await expect(snapToggle).toHaveAttribute("aria-pressed", "true");
    await expect(snapLabel).toHaveText("Snap: ON");
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType),
    ).toMatch(/^y\b.*mandatory/);

    // Click Secondary Hero CTA (#selected-work) -> scrolls to Section 2 cleanly below sticky navbar, Hero pauses rAF
    await labsCta.click();
    await expect
      .poll(async () =>
        Math.round(
          await page.locator("#selected-work").evaluate((el) => el.getBoundingClientRect().top),
        ),
      )
      .toBe(0);
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");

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
      const expectedCenterY = headerBottom + (900 - headerBottom) / 2;
      const actualCenterY = workContainerBox.y + workContainerBox.height / 2;
      expect(Math.abs(actualCenterY - expectedCenterY)).toBeLessThanOrEqual(4);
    }

    // Header ThemeToggle stays synced with Hero toggle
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

    // Scroll to Section 3: heading clears sticky navbar and card fits cleanly in viewport
    await page.evaluate(() => {
      document.getElementById("engineering-card")?.scrollIntoView({ behavior: "instant" });
    });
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

    // Reduced motion forces Snap OFF (inactive & disabled) even when localStorage has "on"
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(snapToggle).toBeDisabled();
    await expect(snapToggle).toHaveAttribute("aria-pressed", "false");
    await expect(snapLabel).toHaveText("Snap: OFF");
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType),
    ).toBe("none");

    // Short viewport (< 700px height) disables scroll snap even when Snap preference is ON
    await page.setViewportSize({ width: 1440, height: 650 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(snapToggle).toBeEnabled();
    await expect(snapToggle).toHaveAttribute("aria-pressed", "true");
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType),
    ).toBe("none");

    // Tablet boundary (768x900): Snap toggle visible and zero horizontal overflow
    await page.setViewportSize({ width: 768, height: 900 });
    await waitForAnimationFrame(page);
    await expect(snapToggle).toBeVisible();
    await expectNoHorizontalOverflow(page, "Horizontal overflow on / at 768x900");

    // Mobile (390x844): Navbar visible at y=0, Hero CTAs visible, Snap toggle hidden & inactive
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(hero).toHaveAttribute("data-wb-state", "ready");
    await expect(header).toBeVisible();
    await expect(snapToggle).toBeHidden();
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType),
    ).toBe("none");
    await expect(cvCta).toBeVisible();
    await expect(labsCta).toBeVisible();
    const [mobileHeaderBox, mobileHeroBox] = await Promise.all([
      header.boundingBox(),
      hero.boundingBox(),
    ]);
    expect(mobileHeaderBox).not.toBeNull();
    expect(mobileHeroBox).not.toBeNull();
    if (mobileHeaderBox && mobileHeroBox) {
      expect(mobileHeroBox.y).toBeGreaterThanOrEqual(
        mobileHeaderBox.y + mobileHeaderBox.height - 1,
      );
    }
    await expectNoHorizontalOverflow(page, "Horizontal overflow on / at 390x844");

    // Toggle Snap back OFF on desktop and verify persistence as OFF
    await page.setViewportSize({ width: 1440, height: 900 });
    await snapToggle.click();
    await expect(snapToggle).toHaveAttribute("aria-pressed", "false");
    await expect(snapLabel).toHaveText("Snap: OFF");
    expect(await page.evaluate(() => localStorage.getItem("drafting-bench-snap"))).toBe("off");
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType),
    ).toBe("none");

    // Inner routes never render Snap toggle or apply scroll snap even if storage is "on"
    await page.evaluate(() => localStorage.setItem("drafting-bench-snap", "on"));
    await page.goto("/about", { waitUntil: "networkidle" });
    const innerHeader = page.locator("header[data-site-header]");
    await expect(innerHeader).toBeVisible();
    await expect(innerHeader).toHaveJSProperty("inert", false);
    await expect(innerHeader.locator("[data-snap-toggle]")).toHaveCount(0);
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType),
    ).toBe("none");

    await page.evaluate(() => {
      localStorage.removeItem("drafting-bench-snap");
      localStorage.removeItem("drafting-bench-theme");
    });

    await monitor.assertClean();
  } finally {
    monitor.detach();
  }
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
  await waitForAnimationFrame(page);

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

test("WorkbenchHero mobile (390x844) avoids desktop canvas chunk, passes axe/CSP, and lazily loads on widening >= 768px", async ({
  page,
  request,
}) => {
  await installCspObserver(page);

  // 1. Mobile (390x844) in both Light & Dark: zero desktop engine chunk requests, clean a11y/CSP
  for (const theme of THEMES) {
    const engineRequests: string[] = [];
    let heroEntryUrl = "";

    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
    const monitor = attachRuntimeMonitors(page);
    const onRequest = (req: { url: () => string }) => {
      const url = req.url();
      if (ENGINE_CHUNK_PATTERN.test(url)) {
        engineRequests.push(url);
      }
      if (HERO_ENTRY_PATTERN.test(url)) {
        heroEntryUrl = url;
      }
    };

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
      expect(loadedScripts.some((url) => ENGINE_CHUNK_PATTERN.test(url))).toBe(false);

      const resolvedEntryUrl =
        heroEntryUrl || loadedScripts.find((url) => HERO_ENTRY_PATTERN.test(url)) || "";
      expect(resolvedEntryUrl).not.toBe("");
      const entryRes = await request.get(resolvedEntryUrl);
      expect(entryRes.status()).toBe(200);
      const entryBytes = (await entryRes.body()).byteLength;
      expect(entryBytes).toBeGreaterThan(0);
      expect(entryBytes).toBeLessThan(8000);

      await expectNoAxeViolations(page, { include: '[data-home-section="workbench-hero"]' });
      await monitor.assertClean();
    } finally {
      monitor.detach();
      page.off("request", onRequest);
    }
  }

  // 2. Widening viewport past 768px lazily fetches and mounts the desktop Canvas engine once
  const lazyEngineRequests: string[] = [];
  const onLazyRequest = (req: { url: () => string }) => {
    if (ENGINE_CHUNK_PATTERN.test(req.url())) {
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
  await installCspObserver(page);
  await page.addInitScript(() => {
    window.__rafCallbackCount = 0;
    window.__shadowBlurWrites = 0;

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
    const engineRequests: string[] = [];

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
    const monitor = attachRuntimeMonitors(page);
    const onRequest = (req: { url: () => string }) => {
      if (ENGINE_CHUNK_PATTERN.test(req.url())) {
        engineRequests.push(req.url());
      }
    };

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

      await monitor.assertClean();
    } finally {
      monitor.detach();
      page.off("request", onRequest);
    }
  }
});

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

    // Bottom control bar is gone; Flip button is positioned above the scaled 3D stage in the right column
    await expect(card.locator("[data-card-side-label]")).toHaveCount(0);
    await expect(card.locator(".bc-edge")).toHaveCount(4);
    await expect(card.locator(".bc-corner-seg")).toHaveCount(16);
    const specBlock = page.locator("[data-availability-spec]");
    await expect(specBlock).toBeVisible();

    const [flipBox, stageBoxForLayout, headingBox, specBox, frontBox] = await Promise.all([
      flipBtn.boundingBox(),
      stage.boundingBox(),
      page.locator("#engineering-card-heading").boundingBox(),
      specBlock.boundingBox(),
      frontFace.boundingBox(),
    ]);
    expect(flipBox).not.toBeNull();
    expect(stageBoxForLayout).not.toBeNull();
    expect(headingBox).not.toBeNull();
    expect(specBox).not.toBeNull();
    expect(frontBox).not.toBeNull();
    if (flipBox && stageBoxForLayout && headingBox && specBox && frontBox) {
      expect(flipBox.y + flipBox.height).toBeLessThanOrEqual(stageBoxForLayout.y + 1);
      expect(flipBox.x).toBeGreaterThan(headingBox.x + headingBox.width);
      expect(specBox.x + specBox.width).toBeLessThan(stageBoxForLayout.x);
      // Scaled physical-card footprint (~32-36rem -> 512-576px, upper cap <= 600px) and ~1.58:1 ratio
      expect(stageBoxForLayout.width).toBeGreaterThanOrEqual(512);
      expect(stageBoxForLayout.width).toBeLessThanOrEqual(600);
      const cardAspect = frontBox.width / frontBox.height;
      expect(cardAspect).toBeGreaterThanOrEqual(1.48);
      expect(cardAspect).toBeLessThanOrEqual(1.68);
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

    // Privacy & truth checks across the full Section 3 (Availability & Spec + BusinessCard3D)
    const section3Text = (await page.locator("#engineering-card").textContent()) ?? "";
    expect(section3Text).not.toContain("+971");
    expect(section3Text).not.toContain("3.28");
    expect(section3Text).not.toMatch(/tutamail|linkedin/i);
    expect(section3Text).not.toMatch(
      /deterministic C firmware|register-level C firmware|register-accurate|bit-accurate|exact C|Timer IRQ|SUNLU/i,
    );
    expect(section3Text).not.toMatch(/delve|tapestry|cutting-edge|seamless|leveraging|testament/i);
    expect(section3Text).toContain("Seeking 8-week Summer 2027 Internship (COE 497)");
    expect(section3Text).toContain(
      "B.S. Computer Engineering · AUS · Dubai, UAE · Expected May 2028",
    );
    expect(section3Text).toContain("Embedded Firmware (STM32/C) · Linux Infrastructure · Robotics");
    expect(section3Text).toContain("Contact email and GPA are listed on the 1-page CV PDF.");
    expect(section3Text).toContain("Direct email contact is included on the 1-page CV PDF.");
    expect(section3Text).toContain("behavioral model");
    expect(section3Text).toContain("In Progress");
    expect(section3Text).toContain("open-loop");
    expect(section3Text).toContain("modeled Rev 2");

    // Verify front links, availability links, zero email/mailto/copy-email UI, and >= 44px touch targets
    await expect(page.locator('#engineering-card a[href^="mailto:"]')).toHaveCount(0);
    await expect(card.locator("[data-copy-email]")).toHaveCount(0);
    await expect(card.locator("[data-copy-status]")).toHaveCount(0);
    const frontGithubLink = frontFace.locator('a[href="https://github.com/NoodleSoce"]');
    await expect(frontGithubLink).toHaveCount(1);
    await expect(
      frontFace.locator('a[href="https://portfolio.omarmaherh.workers.dev"]'),
    ).toHaveCount(1);
    await expect(frontFace.locator('a[href="/omar-hamdan-cv.pdf"]')).toHaveCount(1);
    await expect(frontFace.locator('a[href="/about"]')).toHaveCount(1);
    await expect(specBlock.locator('a[href="/omar-hamdan-cv.pdf"]')).toBeVisible();
    await expect(specBlock.locator('a[href="https://github.com/NoodleSoce"]')).toBeVisible();

    const sectionTargets = await page.locator("#engineering-card").evaluate((el) =>
      Array.from(
        el.querySelectorAll(
          '[data-availability-spec] a, [data-card-face="front"] a, [data-card-face="front"] button, [data-card-flip]',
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
    for (const target of sectionTargets) {
      expect(target.width, `Section 3 target "${target.text}" width < 44px`).toBeGreaterThanOrEqual(
        44,
      );
      expect(
        target.height,
        `Section 3 target "${target.text}" height < 44px`,
      ).toBeGreaterThanOrEqual(44);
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

      // Steep upward drag clamps rotX within 13deg and preserves clearance from toolbar and left spec column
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

        const [flipRect, specRect, rotatorRect] = await Promise.all([
          flipBtn.boundingBox(),
          specBlock.boundingBox(),
          rotator.boundingBox(),
        ]);
        expect(flipRect).not.toBeNull();
        expect(specRect).not.toBeNull();
        expect(rotatorRect).not.toBeNull();
        if (flipRect && specRect && rotatorRect) {
          expect(rotatorRect.y).toBeGreaterThanOrEqual(flipRect.y + flipRect.height - 2);
          expect(rotatorRect.x).toBeGreaterThan(specRect.x + specRect.width);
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

      // Dragging under reduced motion does not activate 3D drag state or trigger an unintended flip on release
      await page.mouse.move(reducedBox.x + reducedBox.width * 0.25, reducedBox.y + 80);
      await page.mouse.down();
      await page.mouse.move(reducedBox.x + reducedBox.width * 0.75, reducedBox.y + 80, {
        steps: 6,
      });
      await expect(card).toHaveAttribute("data-dragging", "false");
      await page.mouse.up();
      await waitForAnimationFrame(page);
      await expect(card).toHaveAttribute("data-flipped", "false");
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

        // Front face overflow, zero clipping & axe check
        await expectNoHorizontalOverflow(
          page,
          `Horizontal overflow on front face at ${viewport.width}x${viewport.height} (${theme})`,
        );

        // Measure the real content box inside each face (ignoring the decorative overflow-clipped .bc-sheen layer)
        const measureFaceContentClip = async (faceLocator: typeof backFace) =>
          faceLocator.evaluate((face) => {
            const content = face.querySelector<HTMLElement>(":scope > .relative.z-10");
            const faceRect = face.getBoundingClientRect();
            const contentRect = content?.getBoundingClientRect();
            const childrenClip = content
              ? Array.from(content.querySelectorAll<HTMLElement>("a, button, h3, p, li")).some(
                  (el) => {
                    const r = el.getBoundingClientRect();
                    return (
                      r.right > faceRect.right + 1 ||
                      r.left < faceRect.left - 1 ||
                      r.bottom > faceRect.bottom + 1 ||
                      r.top < faceRect.top - 1
                    );
                  },
                )
              : true;
            return {
              hasContent: Boolean(content),
              scrollW: content?.scrollWidth ?? 0,
              clientW: content?.clientWidth ?? 0,
              scrollH: content?.scrollHeight ?? 0,
              clientH: content?.clientHeight ?? 0,
              contentOverflowsFace: contentRect
                ? contentRect.right > faceRect.right + 1 || contentRect.bottom > faceRect.bottom + 1
                : true,
              childrenClip,
              faceScrollH: face.scrollHeight,
              faceClientH: face.clientHeight,
            };
          });

        const frontClip = await measureFaceContentClip(card.locator('[data-card-face="front"]'));
        expect(frontClip.hasContent, `Missing front content (${viewport.name}, ${theme})`).toBe(
          true,
        );
        expect(
          frontClip.scrollW,
          `Front content horizontal clip (${viewport.name}, ${theme})`,
        ).toBeLessThanOrEqual(frontClip.clientW + 1);
        expect(
          frontClip.scrollH,
          `Front content vertical clip (${viewport.name}, ${theme})`,
        ).toBeLessThanOrEqual(frontClip.clientH + 1);
        expect(
          frontClip.contentOverflowsFace,
          `Front content overflows face bounds (${viewport.name}, ${theme})`,
        ).toBe(false);
        expect(
          frontClip.childrenClip,
          `Front child clipped outside face (${viewport.name}, ${theme})`,
        ).toBe(false);

        await expectNoAxeViolations(page, {
          label: `Front face axe violations (${viewport.name}, ${theme})`,
        });

        // Flip to back face and wait deterministically for spring settle & paint frame
        await flipBtn.click();
        await expect(card).toHaveAttribute("data-flipped", "true");
        await expect(card).toHaveAttribute("data-card-settled", "true");
        await expect(backFace).toBeVisible();
        await waitForAnimationFrame(page);

        const backClip = await measureFaceContentClip(backFace);
        expect(backClip.hasContent, `Missing back content (${viewport.name}, ${theme})`).toBe(true);
        expect(
          backClip.scrollW,
          `Back content horizontal clip (${viewport.name}, ${theme})`,
        ).toBeLessThanOrEqual(backClip.clientW + 1);
        expect(
          backClip.scrollH,
          `Back content vertical clip (${viewport.name}, ${theme})`,
        ).toBeLessThanOrEqual(backClip.clientH + 1);
        expect(
          backClip.contentOverflowsFace,
          `Back content overflows face bounds (${viewport.name}, ${theme})`,
        ).toBe(false);
        expect(
          backClip.childrenClip,
          `Back child clipped outside face (${viewport.name}, ${theme})`,
        ).toBe(false);

        // Verify back face interactive links keep >= 44px hit targets
        const backTargets = await backFace.evaluate((el) =>
          Array.from(el.querySelectorAll("a, button")).map((node) => {
            const rect = node.getBoundingClientRect();
            return {
              text: (node.textContent ?? "").trim().replace(/\s+/g, " "),
              width: rect.width,
              height: rect.height,
            };
          }),
        );
        for (const target of backTargets) {
          expect(
            target.width,
            `Back target "${target.text}" width < 44px (${viewport.name}, ${theme})`,
          ).toBeGreaterThanOrEqual(44);
          expect(
            target.height,
            `Back target "${target.text}" height < 44px (${viewport.name}, ${theme})`,
          ).toBeGreaterThanOrEqual(44);
        }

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

      // Perimeter prop hotspots never overlap centered identity block or bottom scroll cue; only 1 ThemeToggle exists (in Navbar)
      const overlapCheck = await hero.evaluate((root) => {
        const centerRect = root.querySelector("[data-wb-center]")?.getBoundingClientRect();
        const cueRect = root.querySelector("[data-wb-scroll-cue]")?.getBoundingClientRect();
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
        const navToggle = document.querySelector<HTMLElement>(
          "header[data-site-header] [data-theme-toggle]",
        );
        const navToggleRect = navToggle?.getBoundingClientRect();

        return {
          hasCenter: Boolean(centerRect),
          hasCue: Boolean(cueRect),
          hasHeroThemeSlot: Boolean(root.querySelector("[data-wb-theme-slot]")),
          toggleCount: allToggles.length,
          toggleInHeader: Boolean(navToggle && allToggles.length === 1),
          toggleW: navToggleRect?.width ?? 0,
          toggleH: navToggleRect?.height ?? 0,
          hotspotCount: hotspots.length,
          overlapsCenter: centerRect
            ? hotspots.filter((h) => intersects(h.rect, centerRect)).map((h) => h.id)
            : ["missing-center"],
          overlapsCue: cueRect
            ? hotspots.filter((h) => intersects(h.rect, cueRect)).map((h) => h.id)
            : ["missing-cue"],
        };
      });
      expect(overlapCheck.hasCenter).toBe(true);
      expect(overlapCheck.hasCue).toBe(true);
      expect(overlapCheck.hasHeroThemeSlot).toBe(false);
      expect(overlapCheck.toggleCount).toBe(1);
      expect(overlapCheck.toggleInHeader).toBe(true);
      expect(overlapCheck.toggleW).toBeGreaterThanOrEqual(44);
      expect(overlapCheck.toggleH).toBeGreaterThanOrEqual(44);
      expect(overlapCheck.hotspotCount).toBe(4);
      expect(overlapCheck.overlapsCenter).toEqual([]);
      expect(overlapCheck.overlapsCue).toEqual([]);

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

      // Clicking Navbar theme toggle while inspecting updates theme, icon, aria-pressed, and localStorage while keeping stable aria-label and inspector open
      const navToggle = page.locator("header[data-site-header] [data-theme-toggle]");
      const sunIcon = navToggle.locator('[data-theme-icon="sun"]');
      const moonIcon = navToggle.locator('[data-theme-icon="moon"]');
      const flippedTheme = theme === "light" ? "dark" : "light";
      const flippedLabel = flippedTheme === "dark" ? "CARBON" : "PAPER";
      const origLabel = theme === "dark" ? "CARBON" : "PAPER";

      await navToggle.click();
      await expect(hero).toHaveAttribute("data-wb-inspecting", "true");
      await expect(page.locator("html")).toHaveAttribute("data-theme", flippedTheme);
      await expect(navToggle).toHaveAttribute("aria-label", "Dark theme: Paper or Carbon");
      await expect(navToggle).toHaveAttribute("aria-pressed", String(flippedTheme === "dark"));
      await expect(navToggle.locator("[data-theme-label]")).toHaveText(flippedLabel);
      if (flippedTheme === "dark") {
        await expect(moonIcon).toBeVisible();
        await expect(sunIcon).toBeHidden();
      } else {
        await expect(sunIcon).toBeVisible();
        await expect(moonIcon).toBeHidden();
      }
      expect(await page.evaluate(() => localStorage.getItem("drafting-bench-theme"))).toBe(
        flippedTheme,
      );

      await navToggle.click();
      await expect(hero).toHaveAttribute("data-wb-inspecting", "true");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(navToggle).toHaveAttribute("aria-label", "Dark theme: Paper or Carbon");
      await expect(navToggle).toHaveAttribute("aria-pressed", String(theme === "dark"));
      await expect(navToggle.locator("[data-theme-label]")).toHaveText(origLabel);
      if (theme === "dark") {
        await expect(moonIcon).toBeVisible();
        await expect(sunIcon).toBeHidden();
      } else {
        await expect(sunIcon).toBeVisible();
        await expect(moonIcon).toBeHidden();
      }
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

      // Compact desktop (1024x768): hero stays clean without redundant hero theme slot
      await page.setViewportSize({ width: 1024, height: 768 });
      await waitForAnimationFrame(page);
      await expect(hero.locator("[data-wb-theme-slot]")).toHaveCount(0);
      await expect(page.locator("[data-theme-toggle]")).toHaveCount(1);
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

    // Only the Navbar ThemeToggle renders on mobile too
    await expect(hero.locator("[data-wb-theme-slot]")).toHaveCount(0);
    await expect(page.locator("[data-theme-toggle]")).toHaveCount(1);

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

    // Tap card to inspect, check links & axe, dismiss with Close
    await hero.locator('[data-wb-mobile-card][data-wb-prop="stm32-env-monitor"]').click();
    await expect(hero.locator('[data-wb-detail="stm32-env-monitor"]')).toBeVisible();
    await expect(
      hero.locator('[data-wb-detail="stm32-env-monitor"] a[href="/labs/stm32-env-monitor"]'),
    ).toBeVisible();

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
      footerSnapAlign: getComputedStyle(document.querySelector("footer") as HTMLElement)
        .scrollSnapAlign,
      sectionStops: Array.from(document.querySelectorAll(".home-snap-section")).map((el) => ({
        id: el.id || el.getAttribute("data-home-section") || "",
        align: getComputedStyle(el).scrollSnapAlign,
        stop: getComputedStyle(el).scrollSnapStop,
      })),
    }));
    expect(desktopSnapOn.type).toContain("mandatory");
    expect(desktopSnapOn.type).toMatch(/^y\b/);
    expect(desktopSnapOn.footerSnapAlign).toBe("none");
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

    // Single Navbar ThemeToggle updates theme, stable aria-label, aria-pressed, text label, and sun/moon icon
    await expect(page.locator("[data-theme-toggle]")).toHaveCount(1);
    const toggle = header.locator("[data-theme-toggle]");
    await toggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(toggle).toHaveAttribute("aria-label", "Dark theme: Paper or Carbon");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(toggle.locator("[data-theme-label]")).toHaveText("CARBON");
    await expect(toggle.locator('[data-theme-icon="moon"]')).toBeVisible();
    await expect(toggle.locator('[data-theme-icon="sun"]')).toBeHidden();
    await toggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(toggle).toHaveAttribute("aria-label", "Dark theme: Paper or Carbon");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(toggle.locator("[data-theme-label]")).toHaveText("PAPER");
    await expect(toggle.locator('[data-theme-icon="sun"]')).toBeVisible();
    await expect(toggle.locator('[data-theme-icon="moon"]')).toBeHidden();

    // Scroll to Section 3: heading, spec block, scaled card, AND footer fit cleanly together in the 1440x900 snap viewport below sticky navbar
    await page.evaluate(() => {
      document.getElementById("engineering-card")?.scrollIntoView({ behavior: "instant" });
    });
    const footer = page.locator("footer");
    const [headerBox3, cardHeadingBox, cardSpecBox, cardStageBox, footerBox3] = await Promise.all([
      header.boundingBox(),
      page.locator("#engineering-card-heading").boundingBox(),
      page.locator("[data-availability-spec]").boundingBox(),
      page.locator("[data-card-stage]").boundingBox(),
      footer.boundingBox(),
    ]);
    expect(headerBox3).not.toBeNull();
    expect(cardHeadingBox).not.toBeNull();
    expect(cardSpecBox).not.toBeNull();
    expect(cardStageBox).not.toBeNull();
    expect(footerBox3).not.toBeNull();
    if (headerBox3 && cardHeadingBox && cardSpecBox && cardStageBox && footerBox3) {
      const headerBottom = headerBox3.y + headerBox3.height;
      expect(cardHeadingBox.y).toBeGreaterThanOrEqual(headerBottom + 8);
      expect(cardStageBox.y).toBeGreaterThanOrEqual(headerBottom + 8);
      expect(cardSpecBox.y + cardSpecBox.height).toBeLessThanOrEqual(footerBox3.y + 1);
      expect(cardStageBox.y + cardStageBox.height).toBeLessThanOrEqual(footerBox3.y + 1);
      expect(footerBox3.y).toBeGreaterThanOrEqual(headerBottom);
      expect(footerBox3.y + footerBox3.height).toBeLessThanOrEqual(901);
    }

    // Also verify unified final snap viewport at 1440x700 (shortest snapped desktop height)
    await page.setViewportSize({ width: 1440, height: 700 });
    await waitForAnimationFrame(page);
    await page.evaluate(() => {
      document.getElementById("engineering-card")?.scrollIntoView({ behavior: "instant" });
    });
    await waitForAnimationFrame(page);
    const [headerBox700, cardHeading700, cardSpec700, cardStage700, footerBox700] =
      await Promise.all([
        header.boundingBox(),
        page.locator("#engineering-card-heading").boundingBox(),
        page.locator("[data-availability-spec]").boundingBox(),
        page.locator("[data-card-stage]").boundingBox(),
        footer.boundingBox(),
      ]);
    expect(headerBox700).not.toBeNull();
    expect(cardHeading700).not.toBeNull();
    expect(cardSpec700).not.toBeNull();
    expect(cardStage700).not.toBeNull();
    expect(footerBox700).not.toBeNull();
    if (headerBox700 && cardHeading700 && cardSpec700 && cardStage700 && footerBox700) {
      const headerBottom = headerBox700.y + headerBox700.height;
      expect(cardHeading700.y).toBeGreaterThanOrEqual(headerBottom + 4);
      expect(cardStage700.y).toBeGreaterThanOrEqual(headerBottom + 4);
      expect(cardSpec700.y + cardSpec700.height).toBeLessThanOrEqual(footerBox700.y + 1);
      expect(cardStage700.y + cardStage700.height).toBeLessThanOrEqual(footerBox700.y + 1);
      expect(footerBox700.y + footerBox700.height).toBeLessThanOrEqual(701);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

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
      const navToggle = page.locator("header[data-site-header] [data-theme-toggle]");
      const flippedTheme = theme === "light" ? "dark" : "light";
      await navToggle.click();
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
      await navToggle.click();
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

test("WorkbenchHero survives / -> /projects/stm32-env-monitor -> Back (bfcache) with intact canvas pixels, prop inspection, and Escape close", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await installCspObserver(page);
  const monitor = attachRuntimeMonitors(page);

  const inspectCanvasPixels = async () =>
    page.locator("[data-workbench-hero] [data-wb-canvas]").evaluate((node) => {
      const canvas = node as HTMLCanvasElement;
      const ctx = canvas.getContext("2d");
      if (!ctx || canvas.width === 0 || canvas.height === 0) {
        return { width: canvas.width, height: canvas.height, nonZeroSamples: 0 };
      }
      const samplePoints: readonly [number, number][] = [
        [0.5, 0.5],
        [0.17, 0.24],
        [0.83, 0.24],
        [0.17, 0.75],
        [0.83, 0.75],
      ];
      let nonZeroSamples = 0;
      for (const [fx, fy] of samplePoints) {
        const x = Math.min(canvas.width - 1, Math.floor(canvas.width * fx));
        const y = Math.min(canvas.height - 1, Math.floor(canvas.height * fy));
        const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(x, y, 1, 1).data;
        if (a > 0 && r + g + b > 0) {
          nonZeroSamples += 1;
        }
      }
      return { width: canvas.width, height: canvas.height, nonZeroSamples };
    });

  try {
    await page.goto("/", { waitUntil: "networkidle" });

    const hero = page.locator("[data-workbench-hero]");
    await expect(hero).toHaveAttribute("data-wb-state", "ready");
    await expect(hero).toHaveAttribute("data-wb-mode", "workbench-3d");

    // Navigate from / to /projects/stm32-env-monitor via the hero STM32 prop inspector link
    await hero.locator('[data-wb-hotspot][data-wb-prop="stm32-env-monitor"]').click();
    await expect(hero).toHaveAttribute("data-wb-selected", "stm32-env-monitor");
    const stm32Link = hero.locator(
      '[data-wb-detail="stm32-env-monitor"] a[href="/projects/stm32-env-monitor"]',
    );
    await expect(stm32Link).toBeVisible();
    await Promise.all([page.waitForURL("**/projects/stm32-env-monitor"), stm32Link.click()]);
    await expect(page.locator("h1")).toContainText("STM32");

    // Browser Back returns to /
    await page.goBack({ waitUntil: "load" });
    await expect(page).toHaveURL(/\/$/);
    await expect(hero).toHaveAttribute("data-wb-state", "ready");
    await expect(hero).toHaveAttribute("data-wb-mode", "workbench-3d");
    await waitForAnimationFrame(page);

    const afterBackCanvas = await inspectCanvasPixels();
    expect(afterBackCanvas.width).toBeGreaterThanOrEqual(1400);
    expect(afterBackCanvas.height).toBeGreaterThanOrEqual(800);
    expect(afterBackCanvas.nonZeroSamples).toBe(5);

    // Also exercise persisted pagehide -> pageshow directly so bfcache handler is covered even when CDP disables Chromium bfcache
    await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });
    await waitForAnimationFrame(page);
    await expect(hero).toHaveAttribute("data-wb-state", "ready");

    const afterPersistedCanvas = await inspectCanvasPixels();
    expect(afterPersistedCanvas.width).toBeGreaterThanOrEqual(1400);
    expect(afterPersistedCanvas.height).toBeGreaterThanOrEqual(800);
    expect(afterPersistedCanvas.nonZeroSamples).toBe(5);

    // If bfcache preserved open inspection panel, Escape closes it cleanly first
    if ((await hero.getAttribute("data-wb-inspecting")) === "true") {
      await page.keyboard.press("Escape");
      await expect(hero).toHaveAttribute("data-wb-inspecting", "false");
    }

    // Verify prop inspection and Escape close still work cleanly after Back + bfcache restore
    const robotHotspot = hero.locator('[data-wb-hotspot][data-wb-prop="robot-car"]');
    await robotHotspot.click();
    await expect(hero).toHaveAttribute("data-wb-inspecting", "true");
    await expect(hero).toHaveAttribute("data-wb-selected", "robot-car");
    await expect(hero.locator('[data-wb-detail="robot-car"]')).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(hero).toHaveAttribute("data-wb-inspecting", "false");
    await expect(hero).toHaveAttribute("data-wb-selected", "");
    await expect(robotHotspot).toBeFocused();
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");

    await monitor.assertClean();
  } finally {
    monitor.detach();
  }
});

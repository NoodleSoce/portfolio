import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  attachRuntimeMonitors,
  DESKTOP_FIT_VIEWPORTS,
  expectFitsDesktopViewport,
  expectNoAxeViolations,
  expectNoHorizontalOverflow,
  expectNoLeakedPii,
  installCspObserver,
  THEMES,
  VIEWPORTS,
  waitForAnimationFrame,
} from "./helpers";

const ENGINE_RE = /\/_astro\/engine\.[A-Za-z0-9_-]+\.js$/;
const HERO_JS_RE = /\/_astro\/WorkbenchHero\..+\.js$/;
const OVERCLAIM_RE = /register-level|register-accurate|bit-accurate|exact C|Timer IRQ|SUNLU/i;
const PROPS = [
  ["robot-car", "Robot Car Sim", "tl", "/labs/robot-car-sim", "/projects/robot-car"],
  [
    "stm32-env-monitor",
    "STM32 Env Lab",
    "tr",
    "/labs/stm32-env-monitor",
    "/projects/stm32-env-monitor",
  ],
  [
    "debian-home-server",
    "Debian Server Lab",
    "bl",
    "/labs/debian-home-server",
    "/projects/debian-home-server",
  ],
  ["cv-about", "CV & About", "br", "/about", "/omar-hamdan-cv.pdf"],
] as const;
const PROJECTS = [
  ["stm32-env-monitor", /\.png$/i],
  ["robot-car", /\.jpe?g$/i],
  ["debian-home-server", null],
] as const;

type Box = { x: number; y: number; width: number; height: number };

async function rect(loc: Locator): Promise<Box> {
  const b = await loc.boundingBox();
  expect(b).not.toBeNull();
  return b as Box;
}

function boxesOverlap(a: Box, b: Box, gap = 0): boolean {
  return !(
    a.x + a.width + gap <= b.x ||
    b.x + b.width + gap <= a.x ||
    a.y + a.height + gap <= b.y ||
    b.y + b.height + gap <= a.y
  );
}

async function expectVacatedCornerLayout(
  hero: Locator,
  id: string,
  corner: "tl" | "tr" | "bl" | "br",
  label: string,
) {
  const inspector = hero.locator("#wb-inspector-panel");
  const activeSpot = hero.locator(`[data-wb-hotspot][data-wb-prop="${id}"]`);
  const scrollCue = hero.locator("[data-wb-scroll-cue]");

  await expect(inspector).toHaveAttribute("data-wb-corner", corner);
  await expect(inspector).toHaveAttribute("data-wb-panel-state", "open");
  await expect(inspector).toBeVisible();
  await expect
    .poll(() => activeSpot.evaluate((el) => getComputedStyle(el).transform))
    .not.toBe("none");

  const [heroBox, cardBox, spotBox, cueBox] = await Promise.all([
    rect(hero),
    rect(inspector),
    rect(activeSpot),
    rect(scrollCue),
  ]);

  // Card fits cleanly inside hero bounds with zero edge clipping
  expect(cardBox.x, `${label}: left clip`).toBeGreaterThanOrEqual(heroBox.x + 8);
  expect(cardBox.y, `${label}: top clip`).toBeGreaterThanOrEqual(heroBox.y + 8);
  expect(cardBox.x + cardBox.width, `${label}: right clip`).toBeLessThanOrEqual(
    heroBox.x + heroBox.width - 8,
  );
  expect(cardBox.y + cardBox.height, `${label}: bottom clip`).toBeLessThanOrEqual(
    heroBox.y + heroBox.height - 8,
  );

  // Card sits in the prop's exact vacated corner quadrant
  const midX = heroBox.x + heroBox.width * 0.5;
  const midY = heroBox.y + heroBox.height * 0.5;
  if (corner === "tl" || corner === "bl") {
    expect(cardBox.x + cardBox.width, `${label}: left-half placement`).toBeLessThan(midX);
  } else {
    expect(cardBox.x, `${label}: right-half placement`).toBeGreaterThan(midX);
  }
  if (corner === "tl" || corner === "tr") {
    expect(cardBox.y, `${label}: top-half placement`).toBeLessThan(midY);
  } else {
    expect(cardBox.y + cardBox.height, `${label}: bottom-half placement`).toBeGreaterThan(midY);
  }

  // Active prop hotspot moved cleanly to center and stays clear of card and scroll cue
  expect(Math.abs(spotBox.x + spotBox.width * 0.5 - midX), `${label}: centered X`).toBeLessThan(28);
  expect(Math.abs(spotBox.y + spotBox.height * 0.5 - midY), `${label}: centered Y`).toBeLessThan(
    28,
  );
  expect(boxesOverlap(cardBox, spotBox, 12), `${label}: card overlaps centered prop`).toBe(false);
  expect(boxesOverlap(cardBox, cueBox, 8), `${label}: card overlaps scroll cue`).toBe(false);

  // Card clears all 3 remaining idle corner prop hotspots
  for (const [otherId] of PROPS) {
    if (otherId === id) continue;
    const otherBox = await rect(hero.locator(`[data-wb-hotspot][data-wb-prop="${otherId}"]`));
    expect(boxesOverlap(cardBox, otherBox, 8), `${label}: card overlaps ${otherId}`).toBe(false);
  }
}

async function expectTargets(scope: Locator, css: string, minFont = 0) {
  const bad = await scope.evaluate(
    (root, [sel, mf]) =>
      Array.from(root.querySelectorAll<HTMLElement>(sel as string))
        .filter((e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0)
        .filter((e) => {
          const r = e.getBoundingClientRect();
          const fs = Number.parseFloat(getComputedStyle(e).fontSize);
          return r.width < 44 || r.height < 44 || ((mf as number) > 0 && fs < (mf as number));
        })
        .map((e) => e.textContent?.trim() ?? ""),
    [css, minFont] as const,
  );
  expect(bad, `Small targets in ${css}`).toEqual([]);
}

async function expectPic(scope: Locator, ext: RegExp, requireEager = false) {
  await expect(scope.locator('picture source[type="image/avif"]')).toHaveCount(1);
  await expect(scope.locator('picture source[type="image/webp"]')).toHaveCount(1);
  const img = scope.locator("picture img");
  await expect(img).toHaveAttribute("src", ext);
  if (requireEager) {
    await expect(img).toHaveAttribute("loading", "eager");
  }
  await img.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      img.evaluate((e) => {
        const i = e as HTMLImageElement;
        return i.complete && i.naturalWidth > 0;
      }),
    )
    .toBe(true);
}

async function expectSelectedWorkFits(
  page: Page,
  header: Locator,
  selectedWork: Locator,
  vpHeight: number,
  label: string,
) {
  await expectFitsDesktopViewport(page, selectedWork, { fullViewport: true, label });
  const [headerBox, wsBox] = await Promise.all([
    rect(header),
    rect(selectedWork.locator("[data-work-selector]")),
  ]);
  expect(wsBox.y, `${label}: overlaps sticky header`).toBeGreaterThanOrEqual(
    headerBox.y + headerBox.height - 1,
  );
  expect(wsBox.y + wsBox.height, `${label}: clips past bottom fold`).toBeLessThanOrEqual(
    vpHeight + 1,
  );
}

async function sampleCanvas(page: Page) {
  return page.locator("[data-wb-canvas]").evaluate((node) => {
    const c = node as HTMLCanvasElement;
    const ctx = c.getContext("2d");
    if (!ctx || !c.width || !c.height) return { w: c.width, luma: -1, centerLuma: -1, ok: 0 };
    // Sample pure open ESD mat at top-center (offset +12px off center grid lines, always clear of props/cards)
    const [r = 0, g = 0, b = 0] = ctx.getImageData(
      Math.floor(c.width * 0.5) + 12,
      Math.floor(c.height * 0.12) + 12,
      1,
      1,
    ).data;
    // Average luma across workbench center to detect prop arrival/departure
    const cx = Math.floor(c.width * 0.5);
    const cy = Math.floor(c.height * 0.5);
    const centerSample = ctx.getImageData(cx - 24, cy - 24, 48, 48).data;
    let centerSum = 0;
    for (let i = 0; i < centerSample.length; i += 4) {
      centerSum +=
        ((centerSample[i] ?? 0) + (centerSample[i + 1] ?? 0) + (centerSample[i + 2] ?? 0)) / 3;
    }
    const centerLuma = centerSum / (centerSample.length / 4);
    const pts = [
      [0.5, 0.5],
      [0.17, 0.24],
      [0.83, 0.24],
      [0.17, 0.75],
      [0.83, 0.75],
    ] as const;
    const ok = pts.filter(([fx, fy]) => {
      const [pr = 0, pg = 0, pb = 0, pa = 0] = ctx.getImageData(
        Math.floor(c.width * fx),
        Math.floor(c.height * fy),
        1,
        1,
      ).data;
      return pa > 0 && pr + pg + pb > 0;
    }).length;
    return { w: c.width, luma: (r + g + b) / 3, centerLuma, ok };
  });
}

async function idleRaf(page: Page) {
  return page.evaluate(async () => {
    const s = window.__rafCallbackCount ?? 0;
    await new Promise((r) => setTimeout(r, 250));
    return (window.__rafCallbackCount ?? 0) - s;
  });
}

async function dragCard(page: Page, stage: Locator, fromFx: number, toFx: number) {
  const s = await rect(stage);
  await page.mouse.move(s.x + s.width * fromFx, s.y + s.height * 0.35);
  await page.mouse.down();
  await page.mouse.move(s.x + s.width * toFx, s.y + s.height * 0.35, { steps: 10 });
  await page.mouse.up();
}

test("homepage IA, visible chrome, Hero CTAs, and desktop viewport-fit", async ({ page }) => {
  await installCspObserver(page);
  const mon = attachRuntimeMonitors(page);
  try {
    const header = page.locator("header[data-site-header]");
    const hero = page.locator("[data-workbench-hero]");
    const footer = page.locator("footer");
    for (const vp of DESKTOP_FIT_VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
      await page.goto("/", { waitUntil: "networkidle" });
      await expect(
        page.locator(
          "[data-niri-strip], [data-live-bench], [data-stm32-bench], [data-snap-toggle]",
        ),
      ).toHaveCount(0);
      await expect(hero).toHaveAttribute("data-wb-state", "ready");
      await expect(header).toBeVisible();
      expect(
        await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType),
      ).toBe("none");
      expect(Math.round((await rect(header)).y)).toBe(0);
      await expectFitsDesktopViewport(page, hero, { label: `hero (${vp.name})` });
      expect((await rect(hero.locator("[data-wb-scroll-cue]"))).y).toBeLessThan(vp.height);
      if (vp.width === 1440) {
        await expect(hero.locator('[data-wb-ctas] a[href="/omar-hamdan-cv.pdf"]')).toContainText(
          "Open 1-Page CV",
        );
        await expect(
          hero.locator('[data-wb-ctas] a[href="/labs/stm32-env-monitor"]'),
        ).toContainText("Run STM32 Bench");
        await expect(hero.locator('a[href="#selected-work"]')).toHaveCount(1);
        await expectTargets(hero, "[data-wb-ctas] a");
        await page.keyboard.press("Tab");
        await expect(page.locator("a.skip-link")).toBeFocused();
      }
      const selectedWork = page.locator("#selected-work");
      await page.evaluate(() =>
        document.getElementById("selected-work")?.scrollIntoView({ behavior: "instant" }),
      );
      await waitForAnimationFrame(page);
      await expectSelectedWorkFits(
        page,
        header,
        selectedWork,
        vp.height,
        `selected-work pills (${vp.name})`,
      );
      await selectedWork.locator('[data-ws-view-btn="grid"]').click();
      await waitForAnimationFrame(page);
      await expectSelectedWorkFits(
        page,
        header,
        selectedWork,
        vp.height,
        `selected-work grid (${vp.name})`,
      );
      await selectedWork.locator('[data-ws-view-btn="pills"]').click();
      for (const [id] of PROJECTS) {
        await selectedWork.locator(`[data-ws-item="${id}"]`).click();
        await waitForAnimationFrame(page);
        await expectSelectedWorkFits(
          page,
          header,
          selectedWork,
          vp.height,
          `selected-work spotlight ${id} (${vp.name})`,
        );
      }
      await selectedWork.locator('[data-ws-panel="debian-home-server"] [data-ws-back]').click();
      await page.evaluate(() =>
        document.getElementById("engineering-card")?.scrollIntoView({ behavior: "instant" }),
      );
      await waitForAnimationFrame(page);
      await expectFitsDesktopViewport(page, page.locator("#engineering-card"), {
        label: `section3 (${vp.name})`,
      });
      await expectFitsDesktopViewport(page, footer, { label: `footer (${vp.name})` });
      const f = await rect(footer);
      expect(f.y + f.height).toBeLessThanOrEqual(vp.height + 1);
      const [specBox, cardFaceBox] = await Promise.all([
        rect(page.locator("[data-availability-spec]")),
        rect(page.locator('[data-card-face="front"]')),
      ]);
      expect(
        Math.abs(specBox.height - cardFaceBox.height),
        `section3 height balance (${vp.name})`,
      ).toBeLessThanOrEqual(36);
      expect(
        Math.abs(specBox.y + specBox.height - (cardFaceBox.y + cardFaceBox.height)),
        `section3 bottom align (${vp.name})`,
      ).toBeLessThanOrEqual(6);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await hero.locator("[data-wb-scroll-cue]").click();
    await expect
      .poll(async () =>
        Math.round(
          await page.locator("#selected-work").evaluate((e) => e.getBoundingClientRect().top),
        ),
      )
      .toBe(0);
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
    await page.setViewportSize({ width: 768, height: 900 });
    await expectNoHorizontalOverflow(page, "768px overflow");
    await mon.assertClean();
  } finally {
    mon.detach();
  }
});

test("WorkbenchHero desktop inspect, keyboard nav, reduced motion, 0-FPS rAF, and zero shadowBlur", async ({
  page,
}) => {
  await installCspObserver(page);
  await page.addInitScript(() => {
    window.__rafCallbackCount = 0;
    window.__shadowBlurWrites = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) =>
      raf((t) => {
        window.__rafCallbackCount = (window.__rafCallbackCount ?? 0) + 1;
        cb(t);
      });
    const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, "shadowBlur");
    if (d?.set && d.get) {
      Object.defineProperty(CanvasRenderingContext2D.prototype, "shadowBlur", {
        configurable: true,
        get: d.get,
        set(v: number) {
          if (v > 0) window.__shadowBlurWrites = (window.__shadowBlurWrites ?? 0) + 1;
          d.set?.call(this, v);
        },
      });
    }
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  const mon = attachRuntimeMonitors(page);
  try {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
    await page.goto("/", { waitUntil: "networkidle" });
    const hero = page.locator("[data-workbench-hero]");
    await expect(hero).toHaveAttribute("data-wb-mode", "workbench-3d");
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
    await expect(page.locator("[data-theme-toggle]")).toHaveCount(1);
    const text = (await hero.textContent()) ?? "";
    expectNoLeakedPii(text, "hero");
    expect(text).not.toMatch(OVERCLAIM_RE);
    expect(text).toContain("American University of Sharjah");
    expect(text).toContain("Based in Dubai, UAE");
    expect(text).toContain("COE 497");
    await expect(hero.locator("[data-wb-proof] li:not([aria-hidden])")).toHaveCount(3);
    for (const el of await hero.locator("[data-wb-hotspot]").all()) {
      await expect(el).toHaveAttribute("aria-expanded", "false");
      await expect(el).not.toHaveAttribute("aria-pressed", /.*/);
    }
    expect((await sampleCanvas(page)).luma).toBeGreaterThan(180);
    expect(await idleRaf(page)).toBe(0);
    const before = await page.evaluate(() => window.__rafCallbackCount ?? 0);
    await page.mouse.move(280, 260);
    await page.mouse.move(1140, 620);
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
    expect(await page.evaluate(() => window.__rafCallbackCount ?? 0)).toBeGreaterThan(before);
    expect(await idleRaf(page)).toBe(0);
    await expectNoAxeViolations(page, { include: '[data-home-section="workbench-hero"]' });

    const eng = hero.locator("[data-wb-engraving]");
    const inspector = hero.locator("#wb-inspector-panel");
    const restCenterLuma = (await sampleCanvas(page)).centerLuma;

    for (const [id, label, corner, primary, secondary] of PROPS) {
      const btn = hero.locator(`[data-wb-hotspot][data-wb-prop="${id}"]`);
      await expect(btn).toContainText(label);
      await btn.click();
      await expect(hero).toHaveAttribute("data-wb-selected", id);
      await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
      await expectVacatedCornerLayout(hero, id, corner, `${id} (1440x900)`);
      await expect
        .poll(() => btn.locator(".wb-hotspot-tag").evaluate((e) => getComputedStyle(e).opacity))
        .toBe("0");
      const detail = hero.locator(`[data-wb-detail="${id}"]`);
      await expect(detail.locator("a").first()).toHaveAttribute("href", primary);
      await expect(detail.locator(`a[href="${secondary}"]`)).toBeVisible();
    }
    // Verify compositor-only transitions on the corner inspector panel
    expect(await inspector.evaluate((el) => getComputedStyle(el).transitionProperty)).toMatch(
      /^transform, opacity$|^opacity, transform$/,
    );
    await expect.poll(() => eng.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");

    // Verify centered prop painted over open mat at center (dark mode contrasts bright CV sheet)
    const toggle = page.locator("header[data-site-header] [data-theme-toggle]");
    await toggle.click();
    await expect(hero).toHaveAttribute("data-wb-inspecting", "true");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect.poll(async () => (await sampleCanvas(page)).luma).toBeLessThan(70);
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
    const inspectedDarkSample = await sampleCanvas(page);
    expect(inspectedDarkSample.centerLuma - inspectedDarkSample.luma).toBeGreaterThan(80);
    await expectNoAxeViolations(page, { include: '[data-home-section="workbench-hero"]' });
    await toggle.click();
    await page.evaluate(() => localStorage.removeItem("drafting-bench-theme"));

    // Close via close button -> smooth reverse exit settles hidden, inert, and 0-FPS rAF
    await hero.locator('[data-wb-detail="cv-about"] [data-wb-close]').click();
    await expect(inspector).toHaveJSProperty("inert", true);
    await expect(inspector).toHaveAttribute("hidden", "");
    await expect(inspector).toHaveAttribute("data-wb-panel-state", "closed");
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
    expect(Math.abs((await sampleCanvas(page)).centerLuma - restCenterLuma)).toBeLessThan(12);

    // Keyboard open + Escape close restores focus and settles cleanly
    const spot = hero.locator('[data-wb-hotspot][data-wb-prop="stm32-env-monitor"]');
    await spot.focus();
    await page.keyboard.press("Enter");
    await expect(hero.locator('[data-wb-detail="stm32-env-monitor"]')).toBeVisible();
    await expect(inspector).toHaveAttribute("data-wb-corner", "tr");
    await page.keyboard.press("Escape");
    await expect(spot).toBeFocused();
    await expect(spot).toHaveAttribute("aria-expanded", "false");
    await expect(inspector).toHaveJSProperty("inert", true);
    await expect(inspector).toHaveAttribute("hidden", "");
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
    expect(await idleRaf(page)).toBe(0);

    // Clicking active centered prop again dismisses smoothly; clicking empty mat also dismisses
    const robotSpot = hero.locator('[data-wb-hotspot][data-wb-prop="robot-car"]');
    await robotSpot.click();
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
    await robotSpot.click();
    await expect(hero).toHaveAttribute("data-wb-inspecting", "false");
    await expect(inspector).toHaveAttribute("hidden", "");
    await expect(robotSpot).toBeFocused();

    await robotSpot.click();
    await expect(inspector).toHaveAttribute("data-wb-corner", "tl");
    const heroBox = await rect(hero);
    await page.mouse.click(heroBox.x + heroBox.width * 0.5, heroBox.y + 42);
    await expect(hero).toHaveAttribute("data-wb-inspecting", "false");
    await expect(inspector).toHaveAttribute("hidden", "");
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");

    // Verify vacated-corner clearance & zero clipping at 1280x800 across all 4 corners
    await page.setViewportSize({ width: 1280, height: 800 });
    await waitForAnimationFrame(page);
    for (const [id, , corner] of PROPS) {
      await hero.locator(`[data-wb-hotspot][data-wb-prop="${id}"]`).click();
      await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
      await expectVacatedCornerLayout(hero, id, corner, `${id} (1280x800)`);
    }
    await page.keyboard.press("Escape");
    await expect(inspector).toHaveAttribute("hidden", "");
    await page.setViewportSize({ width: 1440, height: 900 });

    // Reduced motion snaps prop & vacated-corner card immediately with zero motion
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(hero).toHaveAttribute("data-reduced-motion", "true");
    await hero.locator('[data-wb-hotspot][data-wb-prop="robot-car"]').click();
    await expect(inspector).toHaveAttribute("data-wb-corner", "tl");
    await expect(inspector).toHaveAttribute("data-wb-panel-state", "open");
    await expect(hero).toHaveAttribute("data-wb-raf-active", "false");
    await expect(eng).toHaveCSS("opacity", "1");
    await page.keyboard.press("Escape");
    expect(await inspector.evaluate((el) => (el as HTMLElement).hidden)).toBe(true);
    await expect(eng).toHaveCSS("opacity", "0");
    expect(await page.evaluate(() => window.__shadowBlurWrites ?? -1)).toBe(0);
    await mon.assertClean();
  } finally {
    mon.detach();
  }
});

test("WorkbenchHero mobile 2x2 grid skips engine chunk and lazy-loads once >= 768px", async ({
  page,
  request,
}) => {
  await installCspObserver(page);
  for (const theme of THEMES) {
    const engineReqs: string[] = [];
    let entry = "";
    const onReq = (r: { url: () => string }) => {
      if (ENGINE_RE.test(r.url())) engineReqs.push(r.url());
      if (HERO_JS_RE.test(r.url())) entry = r.url();
    };
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
    const mon = attachRuntimeMonitors(page);
    page.on("request", onReq);
    try {
      await page.goto("/", { waitUntil: "networkidle" });
      const hero = page.locator("[data-workbench-hero]");
      await expect(hero).toHaveAttribute("data-wb-mode", "mobile-grid");
      await expect(hero.locator("[data-wb-canvas]")).toBeHidden();
      await expectTargets(hero, "[data-wb-mobile-card]");
      await expectNoHorizontalOverflow(page, `mobile hero (${theme})`);
      await hero.locator('[data-wb-mobile-card][data-wb-prop="stm32-env-monitor"]').click();
      await expectNoAxeViolations(page, { include: '[data-home-section="workbench-hero"]' });
      expect(engineReqs).toEqual([]);
      const url =
        entry ||
        (await page.evaluate(
          () =>
            performance
              .getEntriesByType("resource")
              .map((e) => e.name)
              .find((n) => /\/_astro\/WorkbenchHero\..+\.js$/.test(n)) ?? "",
        ));
      expect((await (await request.get(url)).body()).byteLength).toBeLessThan(8000);
      await mon.assertClean();
    } finally {
      mon.detach();
      page.off("request", onReq);
    }
  }
  const lazy: string[] = [];
  const onLazy = (r: { url: () => string }) => {
    if (ENGINE_RE.test(r.url())) lazy.push(r.url());
  };
  page.on("request", onLazy);
  try {
    const hero = page.locator("[data-workbench-hero]");
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(hero).toHaveAttribute("data-wb-mode", "workbench-3d");
    await expect.poll(async () => (await sampleCanvas(page)).w).toBeGreaterThanOrEqual(1400);
    expect(lazy).toHaveLength(1);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(hero).toHaveAttribute("data-wb-mode", "mobile-grid");
    expect((await sampleCanvas(page)).w).toBe(0);
    await page.setViewportSize({ width: 1440, height: 900 });
    expect(lazy).toHaveLength(1);
  } finally {
    page.off("request", onLazy);
  }
});

test("WorkbenchHero survives Back navigation and bfcache restore", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await installCspObserver(page);
  const mon = attachRuntimeMonitors(page);
  try {
    await page.goto("/", { waitUntil: "networkidle" });
    const hero = page.locator("[data-workbench-hero]");
    await hero.locator('[data-wb-hotspot][data-wb-prop="stm32-env-monitor"]').click();
    await Promise.all([
      page.waitForURL("**/projects/stm32-env-monitor", { waitUntil: "networkidle" }),
      hero
        .locator('[data-wb-detail="stm32-env-monitor"] a[href="/projects/stm32-env-monitor"]')
        .click(),
    ]);
    await expect(page.locator("h1")).toContainText("STM32");
    await waitForAnimationFrame(page);
    await page.goBack({ waitUntil: "networkidle" });
    await expect(page).toHaveURL(/\/$/);
    await expect(hero).toHaveAttribute("data-wb-state", "ready");
    await waitForAnimationFrame(page);
    expect((await sampleCanvas(page)).ok).toBe(5);
    await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });
    await waitForAnimationFrame(page);
    expect((await sampleCanvas(page)).ok).toBe(5);
    if ((await hero.getAttribute("data-wb-inspecting")) === "true")
      await page.keyboard.press("Escape");
    await hero.locator('[data-wb-hotspot][data-wb-prop="robot-car"]').click();
    await page.keyboard.press("Escape");
    await expect(hero).toHaveAttribute("data-wb-inspecting", "false");
    await mon.assertClean();
  } finally {
    mon.detach();
  }
});

test("WorkSelector Pills/Grid, preview bar, 30/70 split, keyboard nav, scroll-preserve, and mobile sheet", async ({
  page,
}) => {
  await installCspObserver(page);
  const mon = attachRuntimeMonitors(page);
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
    await page.goto("/", { waitUntil: "networkidle" });
    const sel = page.locator("[data-work-selector]");
    const spot = sel.locator("[data-ws-spotlight]");
    const bar = sel.locator("[data-ws-preview-bar]");
    await expect(sel).toHaveAttribute("data-ws-ready", "true");
    await expect(sel.locator("[data-ws-filter-btn]")).toHaveCount(0);
    await expect(spot).toHaveJSProperty("inert", true);
    expect(
      await sel
        .locator("[data-ws-item]")
        .evaluateAll((ns) => ns.map((e) => e.getAttribute("data-ws-item"))),
    ).toEqual(PROJECTS.map(([id]) => id));
    const txt = (await sel.textContent()) ?? "";
    expectNoLeakedPii(txt, "WorkSelector");
    expect(txt).not.toMatch(OVERCLAIM_RE);
    for (const [id, ext] of PROJECTS) {
      if (ext) {
        await expectPic(sel.locator(`[data-ws-row="${id}"]`), ext, true);
        await expect(sel.locator(`[data-ws-panel="${id}"] picture img`)).toHaveAttribute(
          "loading",
          "eager",
        );
      } else {
        await expect(sel.locator(`[data-ws-row="${id}"] picture`)).toHaveCount(0);
      }
    }

    await sel.locator('[data-ws-view-btn="grid"]').click();
    await expect(bar).toBeVisible();
    expect(
      await sel
        .locator(".ws-items")
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(/\s+/).length),
    ).toBe(3);
    await sel.locator('[data-ws-item="robot-car"]').hover();
    await expect(bar.locator("[data-ws-preview-serial]")).toHaveText("02");
    await sel.locator('[data-ws-item="robot-car"]').focus();
    await page.keyboard.press("Enter");
    await expect(spot).toHaveJSProperty("inert", false);
    expect(
      await sel.locator(".ws-workspace").evaluate((el) => getComputedStyle(el).transitionProperty),
    ).not.toMatch(/grid-template-columns|column-gap/);
    const [ws, r, sp] = await Promise.all([
      rect(sel.locator(".ws-workspace")),
      rect(sel.locator(".ws-roster-col")),
      rect(spot),
    ]);
    expect(sp.x).toBeGreaterThan(r.x + r.width - 2);
    expect(r.width / ws.width).toBeGreaterThan(0.24);
    expect(sp.width / ws.width).toBeGreaterThan(0.62);

    await page.evaluate(() =>
      document.getElementById("selected-work")?.scrollIntoView({ behavior: "instant" }),
    );
    await sel.locator('[data-ws-view-btn="pills"]').click();
    await waitForAnimationFrame(page);
    const y0 = await page.evaluate(() => window.scrollY);
    const [i1, i2, i3] = PROJECTS.map(([id]) => sel.locator(`[data-ws-item="${id}"]`)) as [
      Locator,
      Locator,
      Locator,
    ];
    await i1.focus();
    await page.keyboard.press("ArrowDown");
    await expect(i2).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(i3).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(i3).toBeFocused();
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - y0)).toBeLessThanOrEqual(4);
    await i2.click();
    await sel.locator('[data-ws-panel="robot-car"] [data-ws-back]').click();
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - y0)).toBeLessThanOrEqual(4);
    await i1.click();
    await sel.locator('[data-ws-view-btn="grid"]').click();
    await expect(sel).toHaveAttribute("data-ws-selected", "");
    await sel.locator('[data-ws-view-btn="pills"]').click();

    for (const vp of VIEWPORTS) {
      for (const theme of THEMES) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await page.goto("/", { waitUntil: "networkidle" });
        await expectTargets(sel, "button, a", 12);
        await expectNoHorizontalOverflow(page, `WorkSelector (${vp.name}, ${theme})`);
        await expectNoAxeViolations(page, { include: '[data-home-section="work-selector"]' });
        await sel.locator('[data-ws-item="stm32-env-monitor"]').click();
        if (vp.name === "mobile") {
          const back = sel.locator('[data-ws-panel="stm32-env-monitor"] [data-ws-back]');
          await expect(back).toBeFocused();
          await expect(sel.locator(".ws-roster-col")).toBeHidden();
          await back.click();
          await expect(sel.locator('[data-ws-item="stm32-env-monitor"]')).toBeFocused();
        } else {
          await expectNoAxeViolations(page, { include: '[data-home-section="work-selector"]' });
        }
      }
    }
    await mon.assertClean();
  } finally {
    mon.detach();
  }
});

test("BusinessCard3D flip, drag, keyboard, inert isolation, reduced motion, and both-face a11y", async ({
  page,
}) => {
  await installCspObserver(page);
  const mon = attachRuntimeMonitors(page);
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
    await page.goto("/", { waitUntil: "networkidle" });
    const card = page.locator("[data-business-card]");
    const stage = card.locator("[data-card-stage]");
    const front = card.locator('[data-card-face="front"]');
    const back = card.locator('[data-card-face="back"]');
    const flip = card.locator("[data-card-flip]");
    await expect(card).toHaveAttribute("data-card-state", "ready");
    const fr = await rect(front);
    expect(fr.width / fr.height).toBeGreaterThanOrEqual(1.48);
    expect(fr.width / fr.height).toBeLessThanOrEqual(1.68);
    expectNoLeakedPii((await page.locator("#engineering-card").textContent()) ?? "", "Section 3");
    const specText = (await page.locator("[data-availability-spec]").textContent()) ?? "";
    for (const snippet of [
      "Status / Target",
      "Program & Location",
      "Focus",
      "Open 1-Page CV",
      "GitHub",
      "The CV carries contact details, GPA, and full coursework.",
    ]) {
      expect(specText).toContain(snippet);
    }
    await expect(
      page.locator('#engineering-card a[href^="mailto:"], [data-copy-email]'),
    ).toHaveCount(0);
    await expectTargets(
      page.locator("#engineering-card"),
      '[data-availability-spec] a, [data-card-face="front"] a, [data-card-flip]',
    );

    await stage.scrollIntoViewIfNeeded();
    await dragCard(page, stage, 0.25, 0.72);
    await expect(card).toHaveAttribute("data-flipped", "true");
    await expect(front).toHaveJSProperty("inert", true);
    await expect(back).toHaveJSProperty("inert", false);
    await back.locator("a").first().focus();
    for (let i = 0; i < 6; i++) {
      expect(
        await page.evaluate(() =>
          Boolean(
            document.querySelector('[data-card-face="front"]')?.contains(document.activeElement),
          ),
        ),
      ).toBe(false);
      await page.keyboard.press("Tab");
    }
    await dragCard(page, stage, 0.72, 0.25);
    await expect(card).toHaveAttribute("data-flipped", "false");
    await flip.focus();
    await page.keyboard.press("Enter");
    await expect(card).toHaveAttribute("data-flipped", "true");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.keyboard.press("Space");
    await expect(card).toHaveAttribute("data-flipped", "false");

    for (const vp of VIEWPORTS) {
      for (const theme of THEMES) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
        await page.goto("/", { waitUntil: "networkidle" });
        await expect(card).toHaveAttribute("data-card-state", "ready");
        await waitForAnimationFrame(page);
        for (const faceName of ["front", "back"] as const) {
          if (faceName === "back") {
            await card.locator("[data-card-flip]").click();
            await expect(card).toHaveAttribute("data-flipped", "true");
            await expect(card).toHaveAttribute("data-card-settled", "true");
          }
          const face = card.locator(`[data-card-face="${faceName}"]`);
          await expectNoHorizontalOverflow(page, `${faceName} overflow (${vp.name}, ${theme})`);
          const ok = await face.evaluate((el) => {
            const c = el.querySelector<HTMLElement>(":scope > .relative.z-10");
            return (
              Boolean(c) &&
              (c?.scrollWidth ?? 1) <= (c?.clientWidth ?? 0) + 1 &&
              (c?.scrollHeight ?? 1) <= (c?.clientHeight ?? 0) + 1
            );
          });
          expect(ok, `${faceName} clipped (${vp.name}, ${theme})`).toBe(true);
          await expectNoAxeViolations(page, { label: `${faceName} axe (${vp.name}, ${theme})` });
        }
      }
    }
    await mon.assertClean();
  } finally {
    mon.detach();
  }
});

import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow, VIEWPORTS } from "./helpers";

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

      await expectNoHorizontalOverflow(
        page,
        `Horizontal overflow on ${route} at ${viewport.width}x${viewport.height}`,
      );
    }
  }

  await page.goto("/about", { waitUntil: "networkidle" });
  const aboutText = (await page.locator("body").textContent()) ?? "";
  expect(aboutText).not.toContain("3.28");
  expect(aboutText).toContain("Signal Processing and Communications");
  expect(aboutText).not.toContain("Signals & Systems");
  expect(aboutText).toContain("Rust (WASM)");
});

import { expect, test } from "@playwright/test";
import {
  attachRuntimeMonitors,
  expectNoHorizontalOverflow,
  expectNoLeakedPii,
  installCspObserver,
  VIEWPORTS,
} from "./helpers";

const SITE_ORIGIN = "https://portfolio.omarmaherh.workers.dev";

const ROUTE_OG_EXPECTATIONS = [
  { route: "/", ogType: "website", ogPath: "/og-image.png", hasPersonSchema: true },
  { route: "/about", ogType: "website", ogPath: "/og/about.png", hasPersonSchema: true },
  { route: "/projects", ogType: "website", ogPath: "/og/projects.png", hasPersonSchema: false },
  {
    route: "/projects/stm32-env-monitor",
    ogType: "article",
    ogPath: "/og/projects/stm32-env-monitor.png",
    hasPersonSchema: false,
  },
  {
    route: "/projects/robot-car",
    ogType: "article",
    ogPath: "/og/projects/robot-car.png",
    hasPersonSchema: false,
  },
  {
    route: "/projects/debian-home-server",
    ogType: "article",
    ogPath: "/og/projects/debian-home-server.png",
    hasPersonSchema: false,
  },
  { route: "/labs", ogType: "website", ogPath: "/og/labs.png", hasPersonSchema: false },
  {
    route: "/labs/stm32-env-monitor",
    ogType: "website",
    ogPath: "/og/labs/stm32-env-monitor.png",
    hasPersonSchema: false,
  },
  {
    route: "/labs/robot-car-sim",
    ogType: "website",
    ogPath: "/og/labs/robot-car-sim.png",
    hasPersonSchema: false,
  },
  {
    route: "/labs/debian-home-server",
    ogType: "website",
    ogPath: "/og/labs/debian-home-server.png",
    hasPersonSchema: false,
  },
] as const;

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
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
});

test("serves deterministic per-route 1200x630 OG PNG cards and valid Person JSON-LD without CSP errors", async ({
  page,
  request,
}) => {
  await installCspObserver(page);
  const monitor = attachRuntimeMonitors(page);

  for (const spec of ROUTE_OG_EXPECTATIONS) {
    const expectedOgUrl = `${SITE_ORIGIN}${spec.ogPath}`;

    const ogResponse = await request.get(spec.ogPath);
    expect(ogResponse.status(), `HTTP status for ${spec.ogPath}`).toBe(200);
    expect(ogResponse.headers()["content-type"] ?? "", `Content-Type for ${spec.ogPath}`).toMatch(
      /image\/png/i,
    );
    const ogBytes = await ogResponse.body();
    expect(ogBytes.subarray(0, 8).toString("hex"), `PNG magic for ${spec.ogPath}`).toBe(
      "89504e470d0a1a0a",
    );
    expect(ogBytes.readUInt32BE(16), `PNG width for ${spec.ogPath}`).toBe(1200);
    expect(ogBytes.readUInt32BE(20), `PNG height for ${spec.ogPath}`).toBe(630);

    await page.goto(spec.route, { waitUntil: "networkidle" });
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", spec.ogType);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      expectedOgUrl,
    );
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute(
      "content",
      expectedOgUrl,
    );

    const jsonLdScripts = page.locator('script[type="application/ld+json"]');
    if (spec.hasPersonSchema) {
      await expect(jsonLdScripts).toHaveCount(1);
      const rawJsonLd = (await jsonLdScripts.first().textContent()) ?? "";
      expectNoLeakedPii(rawJsonLd, `JSON-LD on ${spec.route}`);
      const parsed = JSON.parse(rawJsonLd) as Record<string, unknown>;
      expect(parsed["@context"]).toBe("https://schema.org");
      expect(parsed["@type"]).toBe("Person");
      expect(parsed.name).toBe("Omar Hamdan");
      expect(parsed.url).toBe(`${SITE_ORIGIN}/`);
      expect(parsed.sameAs).toEqual(["https://github.com/NoodleSoce"]);
      expect(parsed).not.toHaveProperty("email");
      expect(parsed).not.toHaveProperty("telephone");
    } else {
      await expect(jsonLdScripts).toHaveCount(0);
    }
  }

  await monitor.assertClean("across OG and JSON-LD routes");
  monitor.detach();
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
      expectNoLeakedPii(pageHtml, `HTML on ${route}`);

      const bodyText = (await page.locator("body").textContent()) ?? "";
      expectNoLeakedPii(bodyText, `body text on ${route}`);

      await expectNoHorizontalOverflow(
        page,
        `Horizontal overflow on ${route} at ${viewport.width}x${viewport.height}`,
      );
    }
  }

  await page.goto("/about", { waitUntil: "networkidle" });
  const aboutText = (await page.locator("body").textContent()) ?? "";
  expectNoLeakedPii(aboutText, "/about");
  expect(aboutText).toContain("Signal Processing and Communications");
  expect(aboutText).not.toContain("Signals & Systems");
  expect(aboutText).toContain("Rust (WASM)");
});

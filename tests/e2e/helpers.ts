import AxeBuilder from "@axe-core/playwright";
import { type ConsoleMessage, expect, type Locator, type Page } from "@playwright/test";

export const ROUTES = [
  "/",
  "/about",
  "/projects",
  "/projects/stm32-env-monitor",
  "/projects/robot-car",
  "/projects/debian-home-server",
  "/labs",
  "/labs/stm32-env-monitor",
  "/labs/robot-car-sim",
  "/labs/debian-home-server",
  "/404",
] as const;

export const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;

export const DESKTOP_FIT_VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "desktop-1280", width: 1280, height: 800 },
] as const;

export const THEMES = ["light", "dark"] as const;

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

export interface RuntimeMonitor {
  consoleErrors: string[];
  consoleCspMessages: string[];
  pageErrors: string[];
  detach: () => void;
  assertClean: (contextLabel?: string) => Promise<void>;
}

export async function installCspObserver(page: Page): Promise<void> {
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
}

export function attachRuntimeMonitors(page: Page): RuntimeMonitor {
  const consoleErrors: string[] = [];
  const consoleCspMessages: string[] = [];
  const pageErrors: string[] = [];

  const onConsole = (msg: ConsoleMessage) => {
    const text = msg.text();
    if (msg.type() === "error") {
      consoleErrors.push(text);
    }
    if (/content security policy|\bcsp\b/i.test(text)) {
      consoleCspMessages.push(`[${msg.type()}] ${text}`);
    }
  };
  const onPageError = (error: Error) => {
    pageErrors.push(error.message);
  };

  page.on("console", onConsole);
  page.on("pageerror", onPageError);

  return {
    consoleErrors,
    consoleCspMessages,
    pageErrors,
    detach: () => {
      page.off("console", onConsole);
      page.off("pageerror", onPageError);
    },
    assertClean: async (contextLabel?: string) => {
      const domCspViolations = await page.evaluate(() => window.__cspViolations ?? []);
      const suffix = contextLabel ? ` ${contextLabel}` : "";
      expect(consoleErrors, `Unexpected console.error${suffix}`).toEqual([]);
      expect(pageErrors, `Unexpected pageerror${suffix}`).toEqual([]);
      expect(consoleCspMessages, `Unexpected CSP console messages${suffix}`).toEqual([]);
      expect(domCspViolations, `Unexpected DOM CSP violations${suffix}`).toEqual([]);
    },
  };
}

export async function waitForInteractiveReady(page: Page): Promise<void> {
  if ((await page.locator("[data-workbench-hero]").count()) > 0) {
    await expect(page.locator("[data-workbench-hero]")).toHaveAttribute("data-wb-state", "ready");
  }
  if ((await page.locator("[data-stm32-bench]").count()) > 0) {
    await expect(page.locator("[data-stm32-bench] [data-bench-status]")).toHaveAttribute(
      "data-state",
      "ready",
    );
  }
  if ((await page.locator("[data-robot-car-bench]").count()) > 0) {
    await expect(page.locator("[data-robot-car-bench]")).toHaveAttribute("data-sim-state", "ready");
  }
  if ((await page.locator("[data-debian-server-bench]").count()) > 0) {
    await expect(page.locator("[data-debian-server-bench]")).toHaveAttribute(
      "data-bench-state",
      "ready",
    );
  }
  if ((await page.locator("[data-business-card]").count()) > 0) {
    await expect(page.locator("[data-business-card]")).toHaveAttribute("data-card-state", "ready");
  }
  if ((await page.locator("[data-work-selector]").count()) > 0) {
    await expect(page.locator("[data-work-selector]")).toHaveAttribute("data-ws-ready", "true");
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  });
}

export async function waitForAnimationFrame(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
}

const EMAIL_ADDRESS_PATTERN = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i;
const GPA_FIGURE_PATTERN = /\b[0-4]\.\d{2}\s*\/\s*4(?:\.00?)?\b|\bGPA\s*[:=]?\s*[0-4]\.\d/i;
const UAE_PHONE_PATTERN = /\+971\b/;
const LINKEDIN_PATTERN = /\blinkedin\b/i;

export function expectNoLeakedPii(text: string, contextLabel: string): void {
  expect(text, `Unexpected email address (${contextLabel})`).not.toMatch(EMAIL_ADDRESS_PATTERN);
  expect(text, `Unexpected GPA figure (${contextLabel})`).not.toMatch(GPA_FIGURE_PATTERN);
  expect(text, `Unexpected phone number (${contextLabel})`).not.toMatch(UAE_PHONE_PATTERN);
  expect(text, `Unexpected LinkedIn reference (${contextLabel})`).not.toMatch(LINKEDIN_PATTERN);
}

export async function expectNoHorizontalOverflow(page: Page, message?: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  if (message) {
    expect(overflow, message).toBe(false);
  } else {
    expect(overflow).toBe(false);
  }
}

export interface DesktopFitOptions {
  maxHeightRatio?: number | undefined;
  tolerancePx?: number | undefined;
  fullViewport?: boolean | undefined;
  label?: string | undefined;
}

export async function expectFitsDesktopViewport(
  page: Page,
  locator: Locator,
  options?: DesktopFitOptions,
): Promise<void> {
  const maxHeightRatio = options?.maxHeightRatio ?? 1;
  const tolerancePx = options?.tolerancePx ?? 2;
  const fullViewport = options?.fullViewport ?? false;
  const label = options?.label ?? "target";

  await expectNoHorizontalOverflow(page, `Horizontal overflow while checking ${label}`);

  const metrics = await locator.evaluate((el) => {
    const header = document.querySelector("header[data-site-header]");
    const navHeight = header ? header.getBoundingClientRect().height : 0;
    const rect = el.getBoundingClientRect();
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      navHeight,
      left: rect.left,
      right: rect.right,
      height: rect.height,
    };
  });

  const availableHeight = fullViewport
    ? metrics.innerHeight
    : metrics.innerHeight - metrics.navHeight;
  const maxHeight = availableHeight * maxHeightRatio + tolerancePx;

  expect(
    metrics.left,
    `${label} clipped on left edge at ${metrics.innerWidth}x${metrics.innerHeight}`,
  ).toBeGreaterThanOrEqual(-tolerancePx);
  expect(
    metrics.right,
    `${label} clipped on right edge at ${metrics.innerWidth}x${metrics.innerHeight}`,
  ).toBeLessThanOrEqual(metrics.innerWidth + tolerancePx);
  expect(
    metrics.height,
    `${label} height (${Math.round(metrics.height)}px) exceeds desktop viewport budget (${Math.round(maxHeight)}px at ${metrics.innerWidth}x${metrics.innerHeight})`,
  ).toBeLessThanOrEqual(maxHeight);
}

export async function expectNoAxeViolations(
  page: Page,
  options?: { include?: string | undefined; label?: string | undefined },
): Promise<void> {
  const builder = new AxeBuilder({ page });
  if (options?.include) {
    builder.include(options.include);
  }
  const axeResults = await builder.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();

  const summary = JSON.stringify(
    axeResults.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.length,
      help: v.help,
    })),
    null,
    2,
  );
  const message = options?.label ? `${options.label}:\n${summary}` : undefined;
  if (message) {
    expect(axeResults.violations, message).toEqual([]);
  } else {
    expect(axeResults.violations).toEqual([]);
  }
}

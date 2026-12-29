import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const DEFAULT_ROUTES = [
  "/",
  "/projects",
  "/labs/stm32-env-monitor",
  "/labs/robot-car-sim",
  "/labs/debian-home-server",
];

const THEMES = ["light", "dark"];
const OUT_DIR = resolve(process.cwd(), ".tmp/screenshots");
const DIST_INDEX = resolve(process.cwd(), "dist/index.html");

function parseArgs(argv) {
  let compact = false;
  let fullPage = false;
  const routes = [];

  for (const arg of argv) {
    if (arg === "--compact") {
      compact = true;
    } else if (arg === "--full-page") {
      fullPage = true;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown flag: ${arg}`);
    } else {
      routes.push(arg.startsWith("/") ? arg : `/${arg}`);
    }
  }

  return {
    viewport: compact ? { width: 1280, height: 800 } : { width: 1440, height: 900 },
    fullPage,
    routes: routes.length > 0 ? routes : DEFAULT_ROUTES,
  };
}

function getFreePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.unref();
    srv.on("error", rej);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 4323;
      srv.close((err) => (err ? rej(err) : res(port)));
    });
  });
}

async function waitForServer(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for astro preview at ${url}`);
}

function routeToSlug(route) {
  const trimmed = route.replace(/^\/+|\/+$/g, "");
  return trimmed === "" ? "home" : trimmed.replaceAll("/", "--");
}

async function waitForInteractiveReady(page) {
  const checks = [
    ["[data-workbench-hero]", "data-wb-state", "ready"],
    ["[data-stm32-bench] [data-bench-status]", "data-state", "ready"],
    ["[data-robot-car-bench]", "data-sim-state", "ready"],
    ["[data-debian-server-bench]", "data-bench-state", "ready"],
    ["[data-business-card]", "data-card-state", "ready"],
    ["[data-work-selector]", "data-ws-ready", "true"],
  ];

  for (const [selector, attr, expected] of checks) {
    const loc = page.locator(selector);
    if ((await loc.count()) > 0) {
      await loc.first().waitFor({ state: "attached", timeout: 10_000 });
      await page.waitForFunction(
        ({ css, name, val }) => document.querySelector(css)?.getAttribute(name) === val,
        { css: selector, name: attr, val: expected },
        { timeout: 10_000 },
      );
    }
  }

  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  });
}

async function stopPreview(child) {
  if (!child || child.exitCode !== null || child.pid === undefined) return;
  const exited = new Promise((r) => child.once("exit", r));
  const killGroup = (signal) => {
    try {
      process.kill(-child.pid, signal);
    } catch {
      try {
        child.kill(signal);
      } catch {
        // Already exited
      }
    }
  };
  killGroup("SIGTERM");
  const timer = setTimeout(() => {
    if (child.exitCode === null) killGroup("SIGKILL");
  }, 3000);
  timer.unref();
  await exited;
  clearTimeout(timer);
}

async function main() {
  if (!existsSync(DIST_INDEX)) {
    throw new Error("dist/index.html not found. Run 'pnpm astro build' or 'just snap' first.");
  }

  const { viewport, fullPage, routes } = parseArgs(process.argv.slice(2));
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  mkdirSync(OUT_DIR, { recursive: true });

  const preview = spawn(
    "pnpm",
    ["astro", "preview", "--host", "127.0.0.1", "--port", String(port), "--ignore-lock"],
    {
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
    },
  );

  let browser;
  try {
    await waitForServer(baseUrl);
    browser = await chromium.launch();

    for (const theme of THEMES) {
      const context = await browser.newContext({ viewport, colorScheme: theme });
      await context.addInitScript((t) => {
        localStorage.setItem("drafting-bench-theme", t);
      }, theme);
      const page = await context.newPage();

      for (const route of routes) {
        await page.goto(`${baseUrl}${route}`, { waitUntil: "networkidle" });
        await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
        await waitForInteractiveReady(page);

        const filename = `${routeToSlug(route)}-${viewport.width}x${viewport.height}-${theme}.png`;
        const outPath = resolve(OUT_DIR, filename);
        await page.screenshot({ path: outPath, fullPage });
        process.stdout.write(`captured .tmp/screenshots/${filename}\n`);
      }

      await context.close();
    }
  } finally {
    await browser?.close();
    await stopPreview(preview);
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});

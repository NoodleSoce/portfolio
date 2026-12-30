import { defineConfig, devices } from "@playwright/test";

const PREVIEW_PORT = 4322;
const PREVIEW_URL = `http://127.0.0.1:${PREVIEW_PORT}`;

export default defineConfig({
  testDir: "./tests",
  testIgnore: ["unit/**"],
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: PREVIEW_URL,
    testIdAttribute: "data-testid",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `pnpm astro preview --host 127.0.0.1 --port ${PREVIEW_PORT} --ignore-lock`,
    url: PREVIEW_URL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});

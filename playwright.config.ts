import { defineConfig, devices } from "@playwright/test";

const database = process.env.ATLAS_TEST_DATABASE_URL;
if (!database || new URL(database).pathname !== "/atlas_e2e") {
  throw new Error("Set ATLAS_TEST_DATABASE_URL to a disposable local atlas_e2e database.");
}

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
    timezoneId: "Asia/Tbilisi",
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      args: ["--enable-unsafe-swiftshader"],
    },
  },
  webServer: {
    command: "node --import tsx tests/seed.ts && npm run start -- -H 127.0.0.1 -p 3100",
    env: { DATABASE_URL: database, CRON_SECRET: "", TZ: "UTC" },
    url: "http://127.0.0.1:3100",
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});

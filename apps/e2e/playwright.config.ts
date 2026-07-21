import { defineConfig } from "@playwright/test";

const WEB_URL = "http://localhost:5173";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  retries: 0,
  reporter: process.env["CI"] ? "line" : "list",
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "pnpm --filter @agent-flow-builder/server run dev",
      url: "http://localhost:3001/health",
      reuseExistingServer: !process.env["CI"],
      timeout: 60_000,
      cwd: "../..",
    },
    {
      command: "pnpm --filter @agent-flow-builder/web run dev",
      url: WEB_URL,
      reuseExistingServer: !process.env["CI"],
      timeout: 60_000,
      cwd: "../..",
    },
  ],
});

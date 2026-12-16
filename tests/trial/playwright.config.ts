import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4197";
export default defineConfig({
  workers: 1,
  reporter: "list",
  outputDir: "../../.devhome/trial-results",
  use: {
    baseURL,
    channel: "chrome",
    locale: "en-US",
    trace: "retain-on-failure",
  },
  webServer: {
    cwd: process.cwd(),
    command:
      "npm run web:preview -- --outDir ../../.devhome/trial-check --port 4197 --strictPort",
    url: baseURL,
  },
});

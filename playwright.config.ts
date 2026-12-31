import { defineConfig } from "@playwright/test";
import { loadSpec } from "./factory/spec.ts";
import { root } from "./factory/config.ts";

const name = process.env["PRODUCT"];
if (!name) throw new Error("Set PRODUCT to the name of a web product");
const port = process.env["PORT"] ?? "4500";

export default defineConfig({
  testDir: `products/${name}/e2e`,
  forbidOnly: true,
  reporter: "line",
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    command: loadSpec(root, name).start!,
    cwd: `products/${name}`,
    env: { PORT: port },
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
});

import { spawn } from "node:child_process";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { tool } from "./check.ts";
import { root } from "./config.ts";
import { loadSpec, productNames } from "./spec.ts";

const port = "4501";

async function ready(url: string): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await fetch(url).catch(() => null);
    if (response?.ok) return;
    await sleep(200);
  }
  throw new Error(`nothing answers on ${url}`);
}

/** Lets Bombadil click at random in each web product. Bombadil has no Windows build. */
export async function fuzz(seconds: number): Promise<number> {
  const products = productNames(root).map((name) => loadSpec(root, name)).filter((spec) => spec.surface === "web");
  let code = 0;
  for (const spec of products) {
    const posix = process.platform !== "win32";
    const server = spawn(spec.start!, {
      cwd: join(root, "products", spec.name), env: { ...process.env, PORT: port }, shell: true, detached: posix, stdio: "ignore",
    });
    try {
      const url = `http://127.0.0.1:${port}`;
      await ready(url);
      const result = tool(root, "@antithesishq/bombadil/bin/bombadil.js", [
        "browser", "test", "--headless", "--no-sandbox", "--exit-on-violation", "--time-limit", `${seconds}s`, url,
      ], { CHROME: chromium.executablePath() });
      console.log(`${result.code === 0 ? "pass" : "FAIL"}  ${spec.name}: ${seconds}s of random use`);
      if (result.code !== 0) console.log(result.output);
      code ||= result.code === 0 ? 0 : 1;
    } finally {
      // The shell started the server, so stop the whole group.
      if (posix) process.kill(-server.pid!);
      else server.kill();
    }
  }
  return code;
}

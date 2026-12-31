import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";

async function freePort() {
  const probe = createServer().listen(0);
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  await once(probe, "close");
  return port;
}

async function get(url) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      return await fetch(url);
    } catch {
      await setTimeout(50);
    }
  }
  throw new Error(`${url} did not answer`);
}

test("the server listens on PORT and serves only the page", async (t) => {
  const port = await freePort();
  const server = spawn(process.execPath, ["server.js"], {
    cwd: import.meta.dirname,
    env: { ...process.env, PORT: String(port) },
  });
  t.after(() => server.kill());

  const page = await get(`http://127.0.0.1:${port}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type"), /text\/html/);
  assert.match(await page.text(), /<title>Tally<\/title>/);
  assert.equal((await get(`http://127.0.0.1:${port}/server.js`)).status, 404);
});

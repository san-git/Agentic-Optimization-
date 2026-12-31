import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { root } from "../config.ts";
import { run } from "../run.ts";

function lint(t: TestContext, path: string, code: string): string {
  const dir = mkdtempSync(join(tmpdir(), "lint-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(join(root, "factory/lint"), join(dir, "factory/lint"), { recursive: true });
  cpSync(join(root, ".oxlintrc.json"), join(dir, ".oxlintrc.json"));
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), code);
  return run(process.execPath, [join(root, "node_modules/oxlint/bin/oxlint"), "--deny-warnings", path], { cwd: dir }).output;
}

test("a product cannot import another product or the factory", (t) => {
  assert.match(lint(t, "products/a/x.ts", 'export * from "../b/y.ts";'), /product-boundary/);
  assert.match(lint(t, "products/a/x.ts", 'await import("../../factory/run.ts");'), /product-boundary/);
  assert.match(lint(t, "factory/x.ts", 'import { y } from "../products/a/y.ts"; y();'), /product-boundary/);
  assert.doesNotMatch(lint(t, "products/a/src/x.ts", 'import { y } from "../y.ts"; y();'), /product-boundary/);
});

test("no test can be skipped or focused", (t) => {
  for (const code of ['test.skip("x", f)', 'describe.only("x", f)', 'test.describe.skip("x", f)', 'it.only.each([])("x", f)']) {
    assert.match(lint(t, "products/a/x.ts", `${code};`), /every-test-runs/, code);
  }
  assert.doesNotMatch(lint(t, "products/a/x.ts", 'test("x", f); list.skip(2);'), /every-test-runs/);
});

test("no error is swallowed, and no type is dodged", (t) => {
  assert.match(lint(t, "products/a/x.ts", "try { f(); } catch {}"), /no-empty/);
  assert.match(lint(t, "products/a/x.ts", "export const x: any = 1;"), /no-explicit-any/);
  assert.match(lint(t, "products/a/x.ts", "// @ts-ignore\nexport const x = 1;"), /ban-ts-comment/);
});

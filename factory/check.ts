import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { agentFileProblems } from "./agent-files.ts";
import { loadConfig } from "./config.ts";
import { git, run, type Result } from "./run.ts";
import { loadSpec, productNames, specProblems } from "./spec.ts";

export type Check = { name: string; run: (root: string) => Result };

/** Runs a tool from node_modules through Node itself, so it starts the same way on Windows. */
export function tool(root: string, script: string, args: string[], env: NodeJS.ProcessEnv = {}): Result {
  return run(process.execPath, [join(root, "node_modules", script), ...args], { cwd: root, env });
}

const report = (problems: string[]): Result => ({ code: problems.length > 0 ? 1 : 0, output: problems.join("\n") });

export const factoryChecks: Check[] = [
  {
    name: "config",
    run: (root) => {
      try {
        loadConfig(root);
        return { code: 0, output: "" };
      } catch (error) {
        return { code: 1, output: (error as Error).message };
      }
    },
  },
  { name: "lint", run: (root) => tool(root, "oxlint/bin/oxlint", ["--deny-warnings", "factory", "products"]) },
  { name: "types", run: (root) => tool(root, "typescript/bin/tsc", ["--noEmit"]) },
  { name: "specs", run: (root) => report(specProblems(root)) },
  { name: "agent files", run: (root) => report(agentFileProblems(root)) },
  {
    name: "factory tests",
    run: (root) => {
      const files = readdirSync(join(root, "factory/test")).filter((file) => file.endsWith(".test.ts"));
      return run(process.execPath, ["--test", ...files.map((file) => `factory/test/${file}`)], { cwd: root });
    },
  },
];

function productChecks(root: string): Check[] {
  return productNames(root).flatMap((name) => {
    const cwd = join(root, "products", name);
    const command = (kind: "setup" | "check"): Check => ({
      name: `${name} ${kind}`,
      run: () => run(loadSpec(root, name)[kind]!, [], { cwd, shell: true }),
    });
    const spec = loadSpec(root, name);
    const browser: Check = {
      name: `${name} browser tests`,
      run: () => tool(root, "@playwright/test/cli.js", ["test", "--trace", "off"], { PRODUCT: name }),
    };
    return [...(spec.setup ? [command("setup")] : []), command("check"), ...(spec.surface === "web" ? [browser] : [])];
  });
}

/** A key for the exact code, platform and Node version. Equal keys give equal results. */
export function cacheKey(root: string): string {
  const hash = createHash("sha256").update(`${process.platform} ${process.arch} ${process.version}`);
  const paths = git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0").filter(Boolean);
  for (const path of [...new Set(paths)].toSorted()) {
    const file = join(root, path);
    hash.update(`\0${path}\0`);
    hash.update(existsSync(file) ? createHash("sha256").update(readFileSync(file)).digest() : "deleted");
  }
  return hash.digest("hex");
}

export function runChecks(root: string, fresh: boolean): number {
  const key = cacheKey(root);
  const cacheDir = join(root, ".factory/passed");
  if (!fresh && existsSync(join(cacheDir, key))) {
    console.log("pass  this exact code already passed on this platform");
    return 0;
  }
  const failed: string[] = [];
  const attempt = (check: Check) => {
    const started = Date.now();
    const result = check.run(root);
    console.log(`${result.code === 0 ? "pass" : "FAIL"}  ${check.name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    if (result.code === 0) return;
    failed.push(check.name);
    console.log(result.output.trimEnd().replace(/^/gm, "      "));
  };
  factoryChecks.forEach(attempt);
  // Product checks read their commands from the specs, so they need the specs to be valid.
  if (!failed.includes("specs")) productChecks(root).forEach(attempt);
  if (failed.length > 0) return 1;
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(join(cacheDir, key), "");
  return 0;
}

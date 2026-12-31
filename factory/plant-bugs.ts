import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { factoryChecks } from "./check.ts";
import { root } from "./config.ts";
import { git } from "./run.ts";

type Bug = { what: string; file: string; find: string; replace: string };

const bugs: Bug[] = [
  {
    what: "Lander rejects a whole failing group instead of bisecting it",
    file: "factory/queue.ts",
    find: "if (group.changes.length === 1) {",
    replace: "if (group.changes.length >= 1) {",
  },
  {
    what: "A crashing repro script counts as a bug and blocks a good build",
    file: "factory/verdict.ts",
    find: "return exitCode === bugExitCode &&",
    replace: "return exitCode !== 0 &&",
  },
  {
    what: "One model both builds and reviews",
    file: "factory.config.json",
    find: '"reviewers": ["claude-opus-5-5",',
    replace: '"reviewers": ["claude-opus-5-6",',
  },
  {
    what: "A failing test is skipped to get a green run",
    file: "factory/test/queue.test.ts",
    find: 'test("lands a green group in one round"',
    replace: 'test.skip("lands a green group in one round"',
  },
  {
    what: "The Lander state may be missing, and nobody handles it",
    file: "factory/lander.ts",
    find: "let state = previous && previous.groups.length > 0 ?",
    replace: "let state = previous.groups.length > 0 ?",
  },
];

function plant(bug: Bug): string[] {
  const dir = mkdtempSync(join(tmpdir(), "planted-"));
  try {
    for (const path of git(root, "ls-files", "--cached", "--others", "--exclude-standard").split("\n")) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      cpSync(join(root, path), join(dir, path));
    }
    symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), "junction");
    const file = join(dir, bug.file);
    const parts = readFileSync(file, "utf8").split(bug.find);
    if (parts.length !== 2) throw new Error(`${bug.file} no longer contains the line to break for: ${bug.what}`);
    writeFileSync(file, parts.join(bug.replace));
    return factoryChecks.filter((check) => check.run(dir).code !== 0).map((check) => check.name);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

let missed = 0;
for (const bug of bugs) {
  const caught = plant(bug);
  if (caught.length === 0) missed += 1;
  console.log(`${caught.length > 0 ? `caught by ${caught.join(", ")}` : "MISSED"}\n    ${bug.what}`);
}
console.log(`\n${bugs.length - missed} of ${bugs.length} planted bugs caught`);
process.exitCode = missed > 0 ? 1 : 0;

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig, root } from "./config.ts";
import { git } from "./run.ts";

/** Copies pstack's Claude Code tree at the pinned commit into .claude/. Rerun it after you change the pin. */
const { repo, sha } = loadConfig().pstack;
const clone = mkdtempSync(join(tmpdir(), "pstack-"));
const claude = join(root, ".claude");
const list = join(claude, "pstack/skills.json");

// Cloud sessions do not add plugin marketplaces that a repository declares, so the skills live here
// as project skills. Project skills have no "pstack:" prefix. The slug below is Cursor's name for Opus.
const adapt = (text: string) => text.replaceAll("pstack:", "").replaceAll("model: claude-opus-5-5-xhigh-fast", "model: opus");
const skip = /\.(jpg|png)$|statechart\/scripts\/test(\/|$)/;

try {
  git(root, "clone", "--quiet", "--filter=blob:none", "--no-checkout", repo, clone);
  git(clone, "sparse-checkout", "set", "harness/pstack/claude-code");
  git(clone, "checkout", "--quiet", sha);
  const source = join(clone, "harness/pstack/claude-code");

  const previous = existsSync(list) ? JSON.parse(readFileSync(list, "utf8")) as string[] : [];
  for (const name of previous) {
    rmSync(join(claude, "skills", name), { recursive: true, force: true });
  }
  for (const part of ["skills", "agents", "docs"]) {
    cpSync(join(source, part), join(claude, part), {
      recursive: true, filter: (path) => !skip.test(path.replaceAll("\\", "/")),
    });
  }
  mkdirSync(join(claude, "pstack"), { recursive: true });
  cpSync(join(source, "LICENSE"), join(claude, "pstack/LICENSE"));
  for (const part of ["skills", "agents", "docs"]) {
    for (const path of readdirSync(join(source, part), { recursive: true, encoding: "utf8" })) {
      const file = join(claude, part, path);
      if (!path.endsWith(".md") || skip.test(path)) continue;
      writeFileSync(file, adapt(readFileSync(file, "utf8")));
    }
  }
  const skills = readdirSync(join(source, "skills")).toSorted();
  writeFileSync(list, `${JSON.stringify(skills, null, 2)}\n`);
  console.log(`${skills.length} pstack skills at ${sha}`);
} finally {
  rmSync(clone, { recursive: true, force: true });
}

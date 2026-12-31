import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, root } from "./config.ts";
import { git, run } from "./run.ts";
import { keepEdit, minTasks } from "./verdict.ts";

type Task = { task: string; criteria: string };
type PromptfooRow = { testIdx: number; provider: { label?: string }; success: boolean; error?: string | null; response?: { output?: string } };

const promptfoo = "promptfoo@0.128.0";

/** Runs both versions on every task. Returns, per task, whether the version in `newLabel` won. */
function evaluate(dir: string, tasks: Task[], versions: { label: string; file: string }[], newLabel: string): boolean[] {
  const { agent, judge } = loadConfig().ab;
  const config = join(dir, `eval-${versions[0]!.label}-first.json`);
  const output = config.replace(/\.json$/, ".result.json");
  writeFileSync(config, JSON.stringify({
    prompts: ["{{task}}"],
    providers: versions.map(({ label, file }) => ({
      id: `file://${join(root, "factory/ab-provider.ts")}`, label, config: { model: agent, skillFile: file },
    })),
    tests: tasks.map(({ task, criteria }) => ({
      vars: { task },
      assert: [{
        type: "select-best", value: criteria,
        provider: { id: `file://${join(root, "factory/ab-provider.ts")}`, config: { model: judge } },
      }],
    })),
  }, null, 2));
  const result = run("npx", ["--yes", promptfoo, "eval", "--config", config, "--output", output, "--no-cache", "--no-table"], {
    cwd: dir, shell: process.platform === "win32",
    env: { PROMPTFOO_DISABLE_TELEMETRY: "1", PROMPTFOO_DISABLE_UPDATE: "1", PROMPTFOO_CONFIG_DIR: join(dir, "promptfoo") },
  });
  if (!existsSync(output)) throw new Error(`promptfoo wrote no result:\n${result.output}`);
  const rows = (JSON.parse(readFileSync(output, "utf8")) as { results: { results: PromptfooRow[] } }).results.results;
  return tasks.map((_, index) => {
    const pair = rows.filter((row) => row.testIdx === index);
    if (pair.length !== 2 || pair.some((row) => !row.response?.output) || pair.filter((row) => row.success).length !== 1) {
      throw new Error(`task ${index + 1} has no clear result, see ${output}`);
    }
    return pair.find((row) => row.success)!.provider.label === newLabel;
  });
}

/** Compares the edited skill with its last commit. Exit code 0 means keep the edit. */
export function ab(skill: string): number {
  const path = `.claude/skills/${skill}/SKILL.md`;
  const taskFile = join(root, "evals", `${skill}.json`);
  if (!existsSync(taskFile)) {
    console.log(`Write evals/${skill}.json first: at least ${minTasks} objects with "task" and "criteria"`);
    return 1;
  }
  const tasks = JSON.parse(readFileSync(taskFile, "utf8")) as Task[];
  if (tasks.length < minTasks) {
    console.log(`evals/${skill}.json has ${tasks.length} tasks, but fewer than ${minTasks} cannot tell a better skill from luck`);
    return 1;
  }
  const after = readFileSync(join(root, path), "utf8");
  const before = git(root, "show", `HEAD:${path}`);
  if (before.trim() === after.trim()) {
    console.log(`${path} has no uncommitted edit to compare`);
    return 1;
  }
  const dir = join(root, ".factory/ab", `${skill}-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`);
  mkdirSync(dir, { recursive: true });
  // The labels are a coin toss, and neither the agents nor the judge ever see them.
  const [newLabel, oldLabel] = Math.random() < 0.5 ? ["x", "y"] : ["y", "x"];
  const versions = [{ label: newLabel!, text: after }, { label: oldLabel!, text: before }].map(({ label, text }) => {
    const file = join(dir, `${label}.md`);
    writeFileSync(file, text);
    return { label, file };
  });
  const first = evaluate(dir, tasks, versions, newLabel!);
  const second = evaluate(dir, tasks, versions.toReversed(), newLabel!);
  const results = tasks.map((_, index) => ({ newWinsFirst: first[index]!, newWinsSecond: second[index]! }));
  const wins = results.filter((task) => task.newWinsFirst && task.newWinsSecond).length;
  const keep = keepEdit(results);
  console.log(`The edit won ${wins} of ${tasks.length} tasks in both orders. ${keep ? "Keep it." : `Drop it: git restore ${path}`}`);
  return keep ? 0 : 1;
}

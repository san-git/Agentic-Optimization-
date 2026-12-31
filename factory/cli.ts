import { appendFileSync } from "node:fs";
import { loadConfig, root } from "./config.ts";
import type { Queue } from "./queue.ts";

const usage = `node factory/cli.ts <command>

  check [--fresh]     run every check, or reuse the pass for this exact code
  build <spec>        2 builders, 2 blind reviewers, at most 2 rounds
  enqueue <branch>    hand a built/... branch to Lander
  fuzz [seconds]      let Bombadil click at random in every web product
  ab <skill>          compare an edited skill with its last commit, blind
  brief               print open decisions and lessons
  key                 print the cache key of this exact code
  land-plan           Lander: stage the next group      (runs in GitHub Actions)
  land-record         Lander: land or bisect that group (runs in GitHub Actions)`;

function env(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`${name} is not set`);
  return value;
}

const setOutput = (name: string, value: string) => appendFileSync(env("GITHUB_OUTPUT"), `${name}=${value}\n`);

async function main(command: string | undefined, argument: string | undefined): Promise<number> {
  switch (command) {
    case "check":
      return (await import("./check.ts")).runChecks(root, argument === "--fresh");
    case "build":
      if (argument) return (await import("./build.ts")).build(argument);
      break;
    case "enqueue":
      if (argument) return (await import("./build.ts")).enqueue(argument);
      break;
    case "fuzz":
      return (await import("./fuzz.ts")).fuzz(Number(argument ?? "20"));
    case "ab":
      if (argument) return (await import("./ab.ts")).ab(argument);
      break;
    case "brief":
      console.log((await import("./agent-files.ts")).brief(root));
      return 0;
    case "key":
      console.log((await import("./check.ts")).cacheKey(root));
      return 0;
    case "land-plan": {
      const { trunk, maxBatch } = loadConfig();
      const previous = env("LANDER_STATE");
      const plan = (await import("./lander.ts")).plan(root, trunk, maxBatch, previous ? JSON.parse(previous) as Queue : null);
      setOutput("done", String(plan.done));
      if (plan.done) return 0;
      setOutput("sha", plan.sha);
      setOutput("state", JSON.stringify(plan.state));
      console.log(`Testing ${plan.sha}: ${plan.state.groups[0]!.changes.map((change) => change.branch).join(", ")}`);
      return 0;
    }
    case "land-record": {
      const state = JSON.parse(env("LANDER_STATE")) as Queue;
      const next = (await import("./lander.ts")).record(root, loadConfig().trunk, env("LANDER_SHA"), state, env("LANDER_OUTCOME"));
      setOutput("state", JSON.stringify(next));
      const lines = [
        ...next.landed.slice(state.landed.length).map((change) => `- landed ${change.branch}`),
        ...next.rejected.slice(state.rejected.length).map((change) => `- sent back ${change.branch}: ${change.reason}`),
      ];
      appendFileSync(env("GITHUB_STEP_SUMMARY"), `${lines.join("\n") || "- the group failed and was split in half"}\n`);
      return 0;
    }
    default:
  }
  console.log(usage);
  return 1;
}

process.exitCode = await main(process.argv[2], process.argv[3]);

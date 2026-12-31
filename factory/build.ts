import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { undecided } from "./agent-files.ts";
import { ask } from "./agent.ts";
import { loadConfig, root } from "./config.ts";
import { git, run } from "./run.ts";
import { loadSpec, type Spec } from "./spec.ts";
import { bugExitCode, decide, reproduces, type Candidate, type Finding } from "./verdict.ts";

type Builder = { id: string; model: string; dir: string; port: number };
type Built = { status: "built" | "needs_decision"; question: string };
type Review = { preferred: string; findings: (Finding & { candidate: string })[] };

const identity = ["-c", "user.name=candidate", "-c", "user.email=candidate@factory.invalid"];
const labels = ["A", "B"];

function prompt(name: "builder" | "reviewer", values: Record<string, string>): string {
  const template = readFileSync(join(root, "factory/prompts", `${name}.md`), "utf8");
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);
}

/** A separate clone with no remote, so nothing in it leads to another agent's work. */
function clone(from: string, to: string): void {
  git(root, "clone", "--quiet", "--no-hardlinks", "--single-branch", from, to);
  git(to, "remote", "remove", "origin");
  symlinkSync(join(root, "node_modules"), join(to, "node_modules"), "junction");
}

function commitWork(dir: string, base: string): { changed: string[]; linesAdded: number } {
  git(dir, "add", "--all");
  git(dir, ...identity, "commit", "--quiet", "--allow-empty", "-m", "Candidate");
  const rows = git(dir, "diff", "--numstat", base, "HEAD").split("\n").filter(Boolean).map((row) => row.split("\t"));
  return {
    changed: rows.map((row) => row[2]!),
    linesAdded: rows.reduce((sum, row) => sum + (Number(row[0]) || 0), 0),
  };
}

function check(builder: Builder, base: string, spec: Spec): { pass: boolean; linesAdded: number; output: string } {
  const { changed, linesAdded } = commitWork(builder.dir, base);
  const allowed = `products/${spec.name}/`;
  const outside = changed.filter((path) => !path.startsWith(allowed));
  if (outside.length > 0) {
    return { pass: false, linesAdded, output: `Only ${allowed} may change. Undo your changes to: ${outside.join(", ")}` };
  }
  if (changed.length === 0) return { pass: false, linesAdded, output: `${allowed} is empty` };
  const result = run(process.execPath, ["factory/cli.ts", "check"], {
    cwd: builder.dir, env: { PORT: String(builder.port) }, timeoutMs: 20 * 60 * 1000,
  });
  return { pass: result.code === 0, linesAdded, output: result.output };
}

/** Runs the reviewer's script against a fresh copy of the candidate. */
function confirm(builder: Builder, finding: Finding, spec: Spec, scratch: string): boolean {
  const dir = mkdtempSync(join(scratch, "repro-"));
  const copy = join(dir, "copy");
  clone(builder.dir, copy);
  if (spec.setup) run(spec.setup, [], { cwd: join(copy, "products", spec.name), shell: true });
  const script = join(copy, "factory-repro.mjs");
  writeFileSync(script, finding.repro);
  const result = run(process.execPath, [script], { cwd: copy, timeoutMs: 120_000, env: { PORT: String(builder.port) } });
  return reproduces(finding, spec.criteria, result.code);
}

async function review(
  model: string, index: number, builders: Builder[], spec: Spec, scratch: string,
): Promise<{ preferred: string; findings: (Finding & { builder: string })[]; usd: number }> {
  const dir = mkdtempSync(join(scratch, "review-"));
  // Each reviewer gets its own coin toss, so a label says nothing about who built what.
  const order = Math.random() < 0.5 ? builders : builders.toReversed();
  order.forEach((builder, position) => clone(builder.dir, join(dir, labels[position]!)));
  const shown = labels.slice(0, order.length);
  const { value, usd } = await ask<Review>({
    model, cwd: dir, tools: true, env: { PORT: String(4700 + index) },
    prompt: prompt("reviewer", {
      name: spec.name, candidates: shown.join(" and "), bugExitCode: String(bugExitCode),
      spec: readFileSync(join(root, "specs", `${spec.name}.md`), "utf8"),
    }),
    schema: {
      type: "object", additionalProperties: false, required: ["preferred", "findings"],
      properties: {
        preferred: { enum: shown },
        findings: {
          type: "array",
          items: {
            type: "object", additionalProperties: false, required: ["candidate", "criterion", "title", "repro"],
            properties: {
              candidate: { enum: shown }, criterion: { enum: spec.criteria }, title: { type: "string" },
              repro: { type: "string", description: "Source of an ES module run with Node from the candidate's root" },
            },
          },
        },
      },
    },
  });
  const builderFor = (label: string) => order[labels.indexOf(label)]!.id;
  const findings = value.findings.map(({ candidate, ...finding }) => ({ ...finding, builder: builderFor(candidate) }));
  return { preferred: builderFor(value.preferred), findings, usd };
}

export async function build(name: string): Promise<number> {
  const config = loadConfig();
  const open = undecided(root);
  if (open.length > 0) {
    console.log(`Not decided yet: ${open.join(", ")}. Run /interview first, so builders do not guess.`);
    return 1;
  }
  const spec = loadSpec(root, name);
  const base = git(root, "rev-parse", "HEAD");
  if (git(root, "status", "--porcelain") !== "") {
    console.log("Commit your changes first. Builders work from the last commit.");
    return 1;
  }
  const runId = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  const runDir = join(root, ".factory/runs", `${name}-${runId}`);
  mkdirSync(runDir, { recursive: true });
  const scratch = mkdtempSync(join(tmpdir(), "factory-"));
  const log: object[] = [];
  const builders: Builder[] = [];
  let usd = 0;
  const finish = (outcome: object, code: number) => {
    writeFileSync(join(runDir, "report.json"), JSON.stringify({ spec: name, base, ...outcome, usd, rounds: log }, null, 2));
    console.log(`Report: ${join(runDir, "report.json")} (agents cost $${usd.toFixed(2)} at list price)`);
    return code;
  };

  try {
    for (const [index, model] of config.builders.entries()) {
      const dir = join(mkdtempSync(join(tmpdir(), "work-")), "repo");
      builders.push({ id: `builder-${index + 1}`, model, dir, port: 4600 + index });
      clone(root, dir);
    }
    let feedback = new Map<string, string>();
    for (let round = 1; ; round += 1) {
      console.log(`Round ${round} of ${config.maxRounds}: 2 builders at work`);
      const answers = await Promise.all(builders.map((builder) => ask<Built>({
        model: builder.model, cwd: builder.dir, tools: true, env: { PORT: String(builder.port) },
        prompt: prompt("builder", {
          name, spec: readFileSync(join(root, "specs", `${name}.md`), "utf8"),
          feedback: feedback.get(builder.id) ?? "This is the first round, so there is no feedback yet.",
        }),
        schema: {
          type: "object", additionalProperties: false, required: ["status", "question"],
          properties: { status: { enum: ["built", "needs_decision"] }, question: { type: "string" } },
        },
      })));
      usd += answers.reduce((sum, answer) => sum + answer.usd, 0);
      const questions = answers.filter(({ value }) => value.status === "needs_decision").map(({ value }) => value.question);
      if (questions.length > 0) {
        console.log(`A builder needs a decision. Answer it once, in the decision files or the spec:\n- ${questions.join("\n- ")}`);
        return finish({ outcome: "needs decision", questions }, 1);
      }

      const checks = new Map(builders.map((builder) => [builder.id, check(builder, base, spec)]));
      const passing = builders.filter((builder) => checks.get(builder.id)!.pass);
      console.log(`${passing.length} of 2 candidates pass the checks`);
      const reviews = passing.length === 0 ? [] : await Promise.all(
        config.reviewers.map((model, index) => review(model, index, passing, spec, scratch)),
      );
      usd += reviews.reduce((sum, item) => sum + item.usd, 0);
      const findings = reviews.flatMap((item) => item.findings).map((finding) => ({
        ...finding,
        reproduced: confirm(builders.find((builder) => builder.id === finding.builder)!, finding, spec, scratch),
      }));
      const candidates: Candidate[] = builders.map((builder) => ({
        id: builder.id,
        checksPass: checks.get(builder.id)!.pass,
        linesAdded: checks.get(builder.id)!.linesAdded,
        votes: reviews.filter((item) => item.preferred === builder.id).length,
        reproduced: findings.filter((finding) => finding.builder === builder.id && finding.reproduced),
      }));
      const verdict = decide(candidates, round, config.maxRounds);
      log.push({
        round, verdict, findings,
        candidates: candidates.map(({ reproduced, ...candidate }) => ({
          ...candidate, model: builders.find((builder) => builder.id === candidate.id)!.model, blockers: reproduced.length,
          ...(candidate.checksPass ? {} : { checkOutput: checks.get(candidate.id)!.output }),
        })),
      });
      console.log(`${findings.filter((finding) => finding.reproduced).length} of ${findings.length} reported bugs reproduced`);

      if (verdict.kind === "ship") {
        const winner = builders.find((builder) => builder.id === verdict.id)!;
        const branch = `built/${name}-${runId}`;
        git(root, "fetch", "--quiet", winner.dir, "HEAD");
        const tree = git(root, "rev-parse", "FETCH_HEAD^{tree}");
        const commit = git(root, "commit-tree", tree, "-p", base, "-m", `Build ${name} from specs/${name}.md`);
        git(root, "branch", branch, commit);
        console.log(`Ready on ${branch}. Hand it to Lander: npm run factory -- enqueue ${branch}`);
        return finish({ outcome: "ready", branch, builtBy: winner.model }, 0);
      }
      if (verdict.kind === "blocked") {
        console.log(`Still broken after ${config.maxRounds} rounds. A person has to look at the report.`);
        for (const { id, dir } of builders) git(dir, "format-patch", "--quiet", "-o", join(runDir, id), base);
        return finish({ outcome: "blocked" }, 1);
      }
      feedback = new Map(candidates.map((candidate) => [
        candidate.id,
        candidate.checksPass
          ? candidate.reproduced.map((bug) => `${bug.criterion}: ${bug.title}\nThis script exits ${bugExitCode} while the bug is there:\n${bug.repro}`).join("\n\n")
          : `The checks fail:\n${checks.get(candidate.id)!.output.slice(-8000)}`,
      ]));
    }
  } finally {
    for (const dir of [scratch, ...builders.map((builder) => dirname(builder.dir))]) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}

export function enqueue(branch: string): number {
  const name = /^built\/(.+)$/.exec(branch)?.[1];
  if (!name || !existsSync(join(root, ".git"))) {
    console.log("Give a built/... branch");
    return 1;
  }
  git(root, "push", "origin", `refs/heads/${branch}:refs/heads/queue/${name}`);
  console.log(`queue/${name} is waiting for Lander`);
  return 0;
}

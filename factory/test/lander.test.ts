import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { plan, record } from "../lander.ts";
import type { Queue } from "../queue.ts";
import { git } from "../run.ts";

const trunk = "trunk";

/** A real remote, a developer's clone and Lander's clone. */
function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "lander-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const [remote, dev, lander] = ["remote", "dev", "lander"].map((name) => join(dir, name)) as [string, string, string];
  mkdirSync(remote);
  git(remote, "init", "--quiet", "--bare", `--initial-branch=${trunk}`);
  git(dir, "clone", "--quiet", remote, dev);
  for (const [key, value] of [["user.name", "t"], ["user.email", "t@example.invalid"], ["core.autocrlf", "false"]]) {
    git(dev, "config", key!, value!);
  }
  git(dev, "checkout", "--quiet", "-b", trunk);
  writeFileSync(join(dev, "base"), "base");
  git(dev, "add", ".");
  git(dev, "commit", "--quiet", "-m", "base");
  git(dev, "push", "--quiet", "origin", trunk);
  git(dir, "clone", "--quiet", remote, lander);
  git(lander, "config", "user.name", "Lander");
  git(lander, "config", "user.email", "lander@example.invalid");

  let clock = 1_700_000_000;
  const enqueue = (name: string, file: string, text: string) => {
    git(dev, "checkout", "--quiet", "-B", name, `origin/${trunk}`);
    writeFileSync(join(dev, file), text);
    git(dev, "add", ".");
    clock += 60;
    process.env["GIT_COMMITTER_DATE"] = `${clock} +0000`;
    git(dev, "commit", "--quiet", "-m", name);
    delete process.env["GIT_COMMITTER_DATE"];
    git(dev, "push", "--quiet", "--force", "origin", `HEAD:refs/heads/queue/${name}`);
  };
  const has = (ref: string, file: string) => git(remote, "ls-tree", "--name-only", ref).split("\n").includes(file);
  const branches = () => git(remote, "for-each-ref", "--format=%(refname:lstrip=2)", "refs/heads").split("\n");
  return { remote, dev, lander, enqueue, has, branches };
}

/** Plays the part of the GitHub workflow. */
function land(repo: string, isGreen: (sha: string) => boolean): { state: Queue; rounds: number } {
  let state: Queue | null = null;
  for (let rounds = 0; ; rounds += 1) {
    const next = plan(repo, trunk, 3, state);
    if (next.done) return { state: state!, rounds };
    state = record(repo, trunk, next.sha, next.state, isGreen(next.sha) ? "success" : "failure");
  }
}

test("lands the good changes, sends the bad one back, and trunk only ever holds tested commits", (t) => {
  const { remote, lander, enqueue, has, branches } = setup(t);
  enqueue("one", "one", "1");
  enqueue("bad", "bad", "x");
  enqueue("three", "three", "3");
  const green = new Set<string>();
  const { rounds } = land(lander, (sha) => {
    const passes = !has(sha, "bad");
    if (passes) green.add(sha);
    return passes;
  });
  assert.equal(rounds, 4);
  assert.ok(green.has(git(remote, "rev-parse", trunk)));
  assert.deepEqual(["one", "three", "bad"].map((file) => has(trunk, file)), [true, true, false]);
  assert.deepEqual(branches(), ["lander/staging", "rejected/bad", trunk]);
});

test("sends back a change that conflicts with trunk without testing it", (t) => {
  const { remote, lander, enqueue, branches } = setup(t);
  enqueue("first", "same", "1");
  enqueue("second", "same", "2");
  const { rounds } = land(lander, () => true);
  assert.equal(rounds, 1);
  assert.equal(git(remote, "show", `${trunk}:same`), "1");
  assert.ok(branches().includes("rejected/second"));
});

test("a change that conflicts only with a rejected neighbour still lands", (t) => {
  const { remote, lander, enqueue } = setup(t);
  enqueue("bad", "same", "bad");
  enqueue("good", "same", "good");
  land(lander, (sha) => git(remote, "show", `${sha}:same`) !== "bad");
  assert.equal(git(remote, "show", `${trunk}:same`), "good");
});

test("a cancelled run changes nothing", (t) => {
  const { remote, lander, enqueue, branches } = setup(t);
  enqueue("one", "one", "1");
  const before = git(remote, "rev-parse", trunk);
  const next = plan(lander, trunk, 3, null);
  assert.ok(!next.done);
  assert.throws(() => record(lander, trunk, next.sha, next.state, "cancelled"), /says nothing about the code/);
  assert.equal(git(remote, "rev-parse", trunk), before);
  assert.ok(branches().includes("queue/one"));
});

test("refuses to land when someone else moved trunk after the test", (t) => {
  const { dev, lander, enqueue } = setup(t);
  enqueue("one", "one", "1");
  const next = plan(lander, trunk, 3, null);
  assert.ok(!next.done);
  git(dev, "checkout", "--quiet", trunk);
  git(dev, "commit", "--quiet", "--allow-empty", "-m", "sneaked in");
  git(dev, "push", "--quiet", "origin", trunk);
  assert.throws(() => record(lander, trunk, next.sha, next.state, "success"), /push/);
});

test("keeps a queue branch whose owner pushed again during the test", (t) => {
  const { lander, enqueue, branches, remote } = setup(t);
  enqueue("one", "one", "1");
  const next = plan(lander, trunk, 3, null);
  assert.ok(!next.done);
  enqueue("one", "one", "2");
  record(lander, trunk, next.sha, next.state, "success");
  assert.ok(branches().includes("queue/one"));
  assert.equal(git(remote, "show", "queue/one:one"), "2");
});

test("an empty queue is done", (t) => {
  assert.deepEqual(plan(setup(t).lander, trunk, 3, null), { done: true });
});

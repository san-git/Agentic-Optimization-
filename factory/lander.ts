import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as queue from "./queue.ts";
import type { Change, Queue } from "./queue.ts";
import { git } from "./run.ts";

export type Plan = { done: true } | { done: false; sha: string; state: Queue };

const stagingBranch = "lander/staging";

function waiting(repo: string): Change[] {
  const lines = git(
    repo, "for-each-ref", "--sort=committerdate", "--format=%(objectname) %(refname:lstrip=3)", "refs/remotes/origin/queue/",
  );
  return lines.split("\n").filter(Boolean).map((line) => {
    const [sha = "", branch = ""] = line.split(" ");
    return { branch, sha };
  });
}

/** Moves a queue branch away, unless its owner pushed something newer in the meantime. */
function clear(repo: string, change: Change): void {
  const lease = `--force-with-lease=refs/heads/${change.branch}:${change.sha}`;
  const result = spawnSync("git", ["push", "--quiet", lease, "origin", `:refs/heads/${change.branch}`], { cwd: repo });
  if (result.status !== 0) console.log(`${change.branch} moved while it was tested. Its new version stays in the queue.`);
}

function sendBack(repo: string, change: Change): void {
  const target = change.branch.replace(/^queue\//, "rejected/");
  git(repo, "push", "--quiet", "--force", "origin", `${change.sha}:refs/heads/${target}`);
  clear(repo, change);
}

/** Merges the group onto trunk. Returns the commit, or the index of the change that conflicts. */
function stage(repo: string, trunk: string, group: Change[]): { sha: string } | { conflict: number } {
  const dir = mkdtempSync(join(tmpdir(), "lander-"));
  try {
    git(repo, "worktree", "add", "--quiet", "--detach", dir, `origin/${trunk}`);
    for (const [index, change] of group.entries()) {
      const args = ["merge", "--quiet", "--no-ff", "-m", `Land ${change.branch.replace(/^queue\//, "")}`, change.sha];
      if (spawnSync("git", args, { cwd: dir }).status !== 0) return { conflict: index };
    }
    return { sha: git(dir, "rev-parse", "HEAD") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
    git(repo, "worktree", "prune");
  }
}

/** Picks the next group and publishes the exact commit that every platform must test. */
export function plan(repo: string, trunk: string, maxBatch: number, previous: Queue | null): Plan {
  git(repo, "fetch", "--quiet", "--prune", "origin", "+refs/heads/*:refs/remotes/origin/*");
  let state = previous && previous.groups.length > 0 ? previous : queue.open(waiting(repo), maxBatch);
  while (queue.current(state).length > 0) {
    const staged = stage(repo, trunk, queue.current(state));
    if ("sha" in staged) {
      git(repo, "push", "--quiet", "--force", "origin", `${staged.sha}:refs/heads/${stagingBranch}`);
      return { done: false, sha: staged.sha, state };
    }
    const next = queue.conflict(state, staged.conflict);
    for (const change of next.rejected.slice(state.rejected.length)) sendBack(repo, change);
    state = next;
  }
  return { done: true };
}

/** Lands or bisects the tested commit. Trunk only ever fast-forwards to a commit that was tested. */
export function record(repo: string, trunk: string, sha: string, state: Queue, outcome: string): Queue {
  if (outcome !== "success" && outcome !== "failure") {
    throw new Error(`tests ended as "${outcome}", which says nothing about the code. The queue is unchanged`);
  }
  git(repo, "fetch", "--quiet", "origin", "+refs/heads/*:refs/remotes/origin/*");
  if (outcome === "success") git(repo, "push", "--quiet", "origin", `${sha}:refs/heads/${trunk}`);
  const next = outcome === "success" ? queue.pass(state) : queue.fail(state);
  for (const change of next.landed.slice(state.landed.length)) clear(repo, change);
  for (const change of next.rejected.slice(state.rejected.length)) sendBack(repo, change);
  return next;
}

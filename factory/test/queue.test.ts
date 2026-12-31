import assert from "node:assert/strict";
import { test } from "node:test";
import { conflict, current, fail, open, pass, type Change, type Queue } from "../queue.ts";

const change = (name: string): Change => ({ branch: `queue/${name}`, sha: `sha-${name}` });
const names = (changes: Change[]) => changes.map((item) => item.branch.slice("queue/".length)).join("");

/** Drives the queue to the end. A commit fails when it holds a bad change. */
function drain(all: string, bad: string, maxBatch = 3): { queue: Queue; tested: string[] } {
  let queue = open([...all].map(change), maxBatch);
  const tested: string[] = [];
  while (current(queue).length > 0) {
    const group = names(current(queue));
    tested.push(group);
    queue = [...group].some((name) => bad.includes(name)) ? fail(queue) : pass(queue);
  }
  return { queue, tested };
}

test("lands a green group in one round", () => {
  const { queue, tested } = drain("abc", "");
  assert.deepEqual(tested, ["abc"]);
  assert.equal(names(queue.landed), "abc");
});

test("tests at most the batch limit at a time", () => {
  assert.deepEqual(drain("abcdefg", "").tested, ["abc", "def", "g"]);
});

test("sends back exactly the bad changes and lands the rest, for every mix of six in any batch size", () => {
  const all = "abcdef";
  for (const maxBatch of [1, 2, 3, 6]) for (let mask = 0; mask < 2 ** all.length; mask += 1) {
    const bad = [...all].filter((_, index) => mask & (1 << index)).join("");
    const { queue } = drain(all, bad, maxBatch);
    assert.equal(names(queue.rejected), bad);
    assert.equal(names(queue.landed), [...all].filter((name) => !bad.includes(name)).join(""));
    assert.ok(queue.rejected.every((item) => item.reason === "tests failed"));
  }
});

test("does not test a commit again that already failed as part of a bigger group", () => {
  assert.deepEqual(drain("abc", "c").tested, ["abc", "a", "b"]);
  assert.deepEqual(drain("abc", "b").tested, ["abc", "a", "b", "c"]);
  assert.deepEqual(drain("abc", "a").tested, ["abc", "a", "bc"]);
});

test("a failure in one batch says nothing about the next batch", () => {
  assert.deepEqual(drain("abcd", "c").tested, ["abc", "a", "b", "d"]);
});

test("rejects a change that conflicts with trunk itself, and keeps its neighbours together", () => {
  const queue = conflict(open([..."abcd"].map(change), 3), 0);
  assert.deepEqual(queue.rejected, [{ ...change("a"), reason: "conflicts with trunk" }]);
  assert.deepEqual(queue.groups.map((group) => names(group.changes)), ["bc", "d"]);
});

test("a change that conflicts only with a neighbour waits for its own turn", () => {
  const queue = conflict(open([..."abc"].map(change), 3), 1);
  assert.deepEqual(queue.rejected, []);
  assert.deepEqual(queue.groups.map((group) => names(group.changes)), ["a", "bc"]);
});

test("dropping the only change of a group leaves nothing to test", () => {
  assert.deepEqual(conflict(open([change("a")], 3), 0).groups, []);
});

test("refuses a result when nothing is being tested", () => {
  const empty = open([], 3);
  assert.throws(() => pass(empty), /nothing is being tested/);
  assert.throws(() => fail(empty), /nothing is being tested/);
  assert.throws(() => conflict(empty, 0), /no such change/);
  assert.throws(() => conflict(open([change("a")], 3), 1), /no such change/);
});

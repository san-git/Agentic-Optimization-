import assert from "node:assert/strict";
import { test } from "node:test";
import { bugExitCode, decide, keepEdit, reproduces, type Candidate, type Finding } from "../verdict.ts";

const finding: Finding = { criterion: "AC-1", title: "bug", repro: "" };
const candidate = (id: string, over: Partial<Candidate> = {}): Candidate => ({
  id, checksPass: true, reproduced: [], votes: 0, linesAdded: 10, ...over,
});

test("only the agreed exit code proves a bug", () => {
  assert.equal(reproduces(finding, ["AC-1"], bugExitCode), true);
  for (const code of [0, 1, 2, -1, 127]) assert.equal(reproduces(finding, ["AC-1"], code), false);
});

test("a bug outside the acceptance criteria does not block", () => {
  assert.equal(reproduces(finding, ["AC-2"], bugExitCode), false);
});

test("ships the clean candidate even when the reviewers prefer the broken one", () => {
  const broken = candidate("a", { votes: 2, reproduced: [finding] });
  assert.deepEqual(decide([broken, candidate("b")], 1, 2), { kind: "ship", id: "b" });
});

test("never ships a candidate whose checks fail", () => {
  assert.deepEqual(decide([candidate("a", { checksPass: false, votes: 2 })], 1, 2), { kind: "retry" });
});

test("votes decide between clean candidates, then the smaller change", () => {
  assert.deepEqual(decide([candidate("a"), candidate("b", { votes: 1, linesAdded: 99 })], 1, 2), { kind: "ship", id: "b" });
  assert.deepEqual(decide([candidate("a"), candidate("b", { linesAdded: 5 })], 1, 2), { kind: "ship", id: "b" });
});

test("stops after the last round instead of arguing on", () => {
  const broken = [candidate("a", { reproduced: [finding] }), candidate("b", { checksPass: false })];
  assert.deepEqual(decide(broken, 1, 2), { kind: "retry" });
  assert.deepEqual(decide(broken, 2, 2), { kind: "blocked" });
});

test("keeps an edit only when it wins two thirds of the tasks in both orders", () => {
  const won = { newWinsFirst: true, newWinsSecond: true };
  const split = { newWinsFirst: true, newWinsSecond: false };
  const lost = { newWinsFirst: false, newWinsSecond: false };
  assert.equal(keepEdit([won, won, won, won, split, lost]), true);
  assert.equal(keepEdit([won, won, won, split, split, split]), false);
  assert.throws(() => keepEdit([won, won, won, won, won]), /at least 6/);
});

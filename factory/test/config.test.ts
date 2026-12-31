import assert from "node:assert/strict";
import { test } from "node:test";
import { parseConfig } from "../config.ts";

const good = {
  trunk: "trunk", builders: ["a", "b"], reviewers: ["c", "d"], maxRounds: 2, maxBatch: 3, maxUsdPerAgent: 5,
  ab: { agent: "a", judge: "b" }, pstack: { repo: "r", sha: "0".repeat(40) },
};
const parse = (over: object) => () => parseConfig(JSON.stringify({ ...good, ...over }));

test("accepts a good config", () => assert.doesNotThrow(parse({})));

test("refuses settings that break the split", () => {
  assert.throws(parse({ reviewers: ["a", "d"] }), /4 different models/);
  assert.throws(parse({ builders: ["a", "b", "e"] }), /exactly 2 builders/);
  assert.throws(parse({ reviewers: ["c"] }), /exactly 2 builders/);
  for (const maxRounds of [0, 3, 1.5]) assert.throws(parse({ maxRounds }), /maxRounds/);
  for (const maxBatch of [0, 4]) assert.throws(parse({ maxBatch }), /maxBatch/);
});

test("refuses a floating pstack version", () => {
  assert.throws(parse({ pstack: { repo: "r", sha: "main" } }), /full commit sha/);
});

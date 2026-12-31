import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type Pair = readonly [string, string];

export type Config = {
  trunk: string;
  builders: Pair;
  reviewers: Pair;
  maxRounds: number;
  maxBatch: number;
  maxUsdPerAgent: number;
  ab: { agent: string; judge: string };
  pstack: { repo: string; sha: string };
};

export const root = dirname(dirname(fileURLToPath(import.meta.url)));

export function parseConfig(text: string): Config {
  const config = JSON.parse(text) as Config;
  const models = [...config.builders, ...config.reviewers];
  if (config.builders.length !== 2 || config.reviewers.length !== 2) {
    throw new Error("factory.config.json: list exactly 2 builders and 2 reviewers");
  }
  if (new Set(models).size !== 4) {
    throw new Error("factory.config.json: builders and reviewers must be 4 different models");
  }
  if (![1, 2].includes(config.maxRounds)) {
    throw new Error("factory.config.json: maxRounds must be 1 or 2");
  }
  if (![1, 2, 3].includes(config.maxBatch)) {
    throw new Error("factory.config.json: maxBatch must be 1, 2 or 3");
  }
  if (!/^[0-9a-f]{40}$/.test(config.pstack.sha)) {
    throw new Error("factory.config.json: pin pstack to a full commit sha");
  }
  return config;
}

export function loadConfig(dir: string = root): Config {
  return parseConfig(readFileSync(join(dir, "factory.config.json"), "utf8"));
}

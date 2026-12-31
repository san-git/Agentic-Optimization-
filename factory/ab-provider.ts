import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ask } from "./agent.ts";

type Options = { id?: string; config: { model: string; skillFile?: string } };

/** Lets promptfoo use Claude Code as both the agent and the judge, so no API key is needed. */
export default class ClaudeCodeProvider {
  readonly #options: Options;

  constructor(options: Options) {
    this.#options = options;
  }

  id(): string {
    return "claude-code";
  }

  async callApi(prompt: string): Promise<{ output: string; cost: number } | { error: string }> {
    const { model, skillFile } = this.#options.config;
    const cwd = mkdtempSync(join(tmpdir(), "ab-"));
    const skill = skillFile ? `Follow these instructions:\n\n${readFileSync(skillFile, "utf8")}\n\nThe task:\n\n` : "";
    try {
      const { value, usd } = await ask<{ answer: string }>({
        model, cwd, tools: false, prompt: `${skill}${prompt}`,
        schema: {
          type: "object", additionalProperties: false, required: ["answer"], properties: { answer: { type: "string" } },
        },
      });
      return { output: value.answer, cost: usd };
    } catch (error) {
      return { error: (error as Error).message };
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }
}

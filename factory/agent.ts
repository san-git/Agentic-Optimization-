import { spawn } from "node:child_process";
import { loadConfig } from "./config.ts";

export type Reply<T> = { value: T; usd: number };

type Request = {
  model: string;
  prompt: string;
  cwd: string;
  schema: object;
  /** Give the agent a shell and file tools. Without them it can only answer. */
  tools: boolean;
  env?: NodeJS.ProcessEnv;
};

const timeoutMs = 45 * 60 * 1000;

/** Runs one headless Claude Code agent and returns its structured answer. */
export function ask<T>(request: Request): Promise<Reply<T>> {
  const args = [
    "-p", "--model", request.model, "--output-format", "json", "--json-schema", JSON.stringify(request.schema),
    "--setting-sources", "project", "--strict-mcp-config", "--no-session-persistence",
    "--max-budget-usd", String(loadConfig().maxUsdPerAgent),
  ];
  if (request.tools) args.push("--permission-mode", "acceptEdits", "--allowedTools", "Bash,Read,Write,Edit,Glob,Grep");
  else args.push("--tools", "");
  return new Promise((resolve, reject) => {
    const child = spawn("claude", args, {
      cwd: request.cwd, env: { ...process.env, ...request.env }, timeout: timeoutMs, stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", () => {
      const failed = (why: string) => reject(new Error(`${request.model}: ${why}`));
      try {
        const body = JSON.parse(stdout) as {
          is_error: boolean; subtype: string; result?: string; structured_output?: T; total_cost_usd: number;
        };
        if (body.is_error || body.structured_output === undefined) return failed(body.result ?? body.subtype);
        resolve({ value: body.structured_output, usd: body.total_cost_usd });
      } catch {
        failed(`no readable answer\n${stdout.slice(0, 2000)}${stderr.slice(0, 2000)}`);
      }
    });
    child.stdin.end(request.prompt);
  });
}

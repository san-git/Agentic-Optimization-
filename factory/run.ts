import { spawnSync } from "node:child_process";

export type Result = { code: number; output: string };

/** Runs a program without a shell. A program that cannot start or is killed reports code -1. */
export function run(
  command: string,
  args: string[],
  options: { cwd: string; timeoutMs?: number; env?: NodeJS.ProcessEnv; shell?: boolean },
): Result {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    timeout: options.timeoutMs,
    env: { ...process.env, ...options.env },
    shell: options.shell ?? false,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}${result.error ? String(result.error) : ""}`;
  return { code: result.status ?? -1, output };
}

/** Runs git and returns trimmed stdout. Throws on failure. */
export function git(cwd: string, ...args: string[]): string {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed:\n${result.stderr}`);
  return result.stdout.trim();
}

export type Finding = { criterion: string; title: string; repro: string };

export type Candidate = {
  id: string;
  checksPass: boolean;
  /** Findings whose repro the factory ran and saw fail. Nothing else blocks. */
  reproduced: Finding[];
  votes: number;
  linesAdded: number;
};

export type Verdict = { kind: "ship"; id: string } | { kind: "retry" } | { kind: "blocked" };

/** A repro script exits with this code when, and only when, it saw the bug. A crash is not a bug report. */
export const bugExitCode = 42;

export function reproduces(finding: Finding, criteria: string[], exitCode: number): boolean {
  return exitCode === bugExitCode && criteria.includes(finding.criterion);
}

export function decide(candidates: Candidate[], round: number, maxRounds: number): Verdict {
  const [best] = candidates
    .filter((candidate) => candidate.checksPass && candidate.reproduced.length === 0)
    .toSorted((a, b) => b.votes - a.votes || a.linesAdded - b.linesAdded);
  if (best) return { kind: "ship", id: best.id };
  return round < maxRounds ? { kind: "retry" } : { kind: "blocked" };
}

export const minTasks = 6;

/**
 * Each task is judged twice with the two versions in swapped order. A version wins a task only if
 * it wins both times. If the versions are equally good, a win happens 1 time in 4 per side, so
 * 4 wins out of 6 is luck less than 4% of the time.
 */
export function keepEdit(tasks: { newWinsFirst: boolean; newWinsSecond: boolean }[]): boolean {
  if (tasks.length < minTasks) throw new Error(`need at least ${minTasks} tasks, got ${tasks.length}`);
  const wins = tasks.filter((task) => task.newWinsFirst && task.newWinsSecond).length;
  return wins * 3 >= tasks.length * 2;
}

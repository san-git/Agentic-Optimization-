import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { missingSections } from "./spec.ts";

const maxAgentFileLines = 40;
const maxSkillLines = 60;

const decisions: Record<string, string[]> = {
  "design-principles": ["Tradeoffs", "Defaults", "Never"],
  "project-goals": ["Priorities", "How we measure each one"],
  "empirical-research": ["When to test first", "How to test an idea"],
};

const skillPath = (name: string) => `.claude/skills/${name}/SKILL.md`;
const lineCount = (text: string) => text.trimEnd().split("\n").length;

/** The decision files the interview has not produced yet. */
export function undecided(root: string): string[] {
  return Object.keys(decisions).filter((name) => !existsSync(join(root, skillPath(name))));
}

export function agentFileProblems(root: string): string[] {
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const problems: string[] = [];
  const cap = (path: string, max: number) => {
    const lines = lineCount(read(path));
    if (lines > max) problems.push(`${path}: ${lines} lines, limit ${max}. Turn a rule into a check and delete its text`);
  };
  cap("CLAUDE.md", maxAgentFileLines);
  const vendored = new Set(JSON.parse(read(".claude/pstack/skills.json")) as string[]);
  for (const name of readdirSync(join(root, ".claude/skills")).filter((skill) => !vendored.has(skill))) {
    cap(skillPath(name), maxSkillLines);
  }
  for (const [name, required] of Object.entries(decisions)) {
    if (!existsSync(join(root, skillPath(name)))) continue;
    const missing = missingSections(read(skillPath(name)), required);
    if (missing.length > 0) problems.push(`${skillPath(name)}: missing or empty section: ${missing.join(", ")}`);
  }
  return problems;
}

/** Session-start text: what is undecided, and the lessons kept in brain/. */
export function brief(root: string): string {
  const open = undecided(root);
  const notes = readdirSync(join(root, "brain")).filter((file) => file.endsWith(".md") && file !== "README.md").toSorted();
  const titles = notes.map((file) => {
    const title = readFileSync(join(root, "brain", file), "utf8").split("\n", 1)[0]!.replace(/^#\s*/, "");
    return `- brain/${file}: ${title}`;
  });
  return [
    open.length > 0 ? `Undecided: ${open.join(", ")}. The factory will not build until /interview writes them.` : "",
    titles.length > 0 ? `Lessons from earlier sessions. Read the ones that fit the task:\n${titles.join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

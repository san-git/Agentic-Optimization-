import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { agentFileProblems, brief, undecided } from "../agent-files.ts";
import { parseSpec, specProblems } from "../spec.ts";

const spec = (head: string, acceptance = "- AC-1: adds\n- AC-2: subtracts") =>
  `---\n${head}\n---\n# Sums\n\n## Goal\n\nDo sums.\n\n## Acceptance\n\n${acceptance}\n\n## Out of scope\n\nDivision.\n`;
const library = "surface: library\ncheck: node --test";

function tree(t: TestContext, files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "spec-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

test("reads a spec", () => {
  assert.deepEqual(parseSpec("sums", spec(`${library}\nsetup: npm ci`)), {
    name: "sums", surface: "library", check: "node --test", setup: "npm ci", criteria: ["AC-1", "AC-2"],
  });
});

test("says what is wrong with a spec", () => {
  const cases: [string, string, RegExp][] = [
    ["Sums", spec(library), /kebab-case/],
    ["sums", "# Sums", /frontmatter/],
    ["sums", spec("surface: library"), /check must be/],
    ["sums", spec("surface: toaster\ncheck: x"), /surface must be one of/],
    ["sums", spec(`${library}\nowner: me`), /unknown field "owner"/],
    ["sums", spec(`${library}\nnonsense`), /cannot read frontmatter line "nonsense"/],
    ["sums", spec("surface: web\ncheck: x"), /start command/],
    ["sums", spec(library, ""), /missing or empty section: Acceptance/],
    ["sums", spec(library, "no list"), /at least one/],
    ["sums", spec(library, "- AC-1: a\n- AC-3: b"), /acceptance line 2 must start with "- AC-2: "/],
  ];
  for (const [name, text, message] of cases) assert.throws(() => parseSpec(name, text), message);
});

test("wants a test for every criterion of a built product", (t) => {
  const files = { "specs/sums.md": spec(library), "products/sums/sums.test.js": 'test("AC-1 adds")', "products/sums/README.md": "AC-2" };
  assert.deepEqual(specProblems(tree(t, files)), ["products/sums: no test names AC-2"]);
  assert.deepEqual(specProblems(tree(t, { ...files, "products/sums/more.test.js": 'test("AC-2 subtracts")' })), []);
});

test("does not mistake AC-10 for AC-1", (t) => {
  const files = { "specs/sums.md": spec(library, "- AC-1: adds"), "products/sums/sums.test.js": "AC-10" };
  assert.deepEqual(specProblems(tree(t, files)), ["products/sums: no test names AC-1"]);
});

test("refuses a product without a spec", (t) => {
  assert.deepEqual(specProblems(tree(t, { "specs/README.md": "", "products/rogue/x": "" })), ["products/rogue: no specs/rogue.md"]);
});

test("wants a feature map and a browser test for a web product", (t) => {
  const files: Record<string, string> = {
    "specs/page.md": spec("surface: web\ncheck: x\nstart: node server.js", "- AC-1: opens"),
    "products/page/page.test.js": "AC-1",
  };
  assert.deepEqual(specProblems(tree(t, files)), [
    "products/page: add a feature map in features/*.md",
    "products/page: add a Playwright test in e2e/*.spec.ts",
  ]);
  files["products/page/e2e/page.spec.ts"] = "";
  files["products/page/features/page.md"] = "## Sub-features\n\nx\n\n## Driving it\n\nx\n\n## Gotchas\n\nx\n";
  assert.deepEqual(specProblems(tree(t, files)), [
    "products/page/features/page.md: missing section: How to get to it (user POV)",
  ]);
});

const agentFiles = { "CLAUDE.md": "short", ".claude/pstack/skills.json": '["how"]', ".claude/skills/how/SKILL.md": "x\n".repeat(500) };

test("caps the agent files, but not the vendored skills", (t) => {
  assert.deepEqual(agentFileProblems(tree(t, agentFiles)), []);
  const long = { ...agentFiles, "CLAUDE.md": "x\n".repeat(41), ".claude/skills/mine/SKILL.md": "x\n".repeat(61) };
  assert.deepEqual(agentFileProblems(tree(t, long)).map((problem) => problem.split(":")[0]), [
    "CLAUDE.md", ".claude/skills/mine/SKILL.md",
  ]);
});

test("a decision file needs all of its sections", (t) => {
  const path = ".claude/skills/project-goals/SKILL.md";
  const dir = tree(t, { ...agentFiles, [path]: "## Priorities\n\n1. Speed\n" });
  assert.deepEqual(agentFileProblems(dir), [`${path}: missing or empty section: How we measure each one`]);
  assert.deepEqual(undecided(dir), ["design-principles", "empirical-research"]);
});

test("a session starts with the open decisions and the lessons", (t) => {
  const text = brief(tree(t, { ...agentFiles, "brain/README.md": "# About", "brain/ports.md": "# Ports clash on macOS\n\nMore." }));
  assert.match(text, /Undecided: design-principles, project-goals, empirical-research/);
  assert.match(text, /- brain\/ports\.md: Ports clash on macOS/);
  assert.doesNotMatch(text, /About/);
});

test("accepts a complete web product", (t) => {
  const sections = ["Sub-features", "How to get to it (user POV)", "Driving it", "Gotchas"];
  assert.deepEqual(specProblems(tree(t, {
    "specs/page.md": spec("surface: web\ncheck: x\nstart: node server.js", "- AC-1: opens"),
    "products/page/e2e/page.spec.ts": 'test("AC-1 opens")',
    "products/page/features/page.md": sections.map((title) => `## ${title}\n\nx\n`).join("\n"),
  })), []);
});

test("counts a criterion only when a test of the product itself names it", (t) => {
  for (const path of ["sums.js", "tests.md", "node_modules/dep/test.js", "dist/sums.test.js", "target/test.rs", "build/test.js", ".venv/test.py"]) {
    const files = { "specs/sums.md": spec(library, "- AC-1: adds"), [`products/sums/${path}`]: "AC-1" };
    assert.deepEqual(specProblems(tree(t, files)), ["products/sums: no test names AC-1"], path);
  }
});

test("files elsewhere in a web product do not pass for the feature map or the browser test", (t) => {
  const found = specProblems(tree(t, {
    "specs/page.md": spec("surface: web\ncheck: x\nstart: node server.js", "- AC-1: opens"),
    "products/page/old/features/page.md": "", "products/page/features/page.md.bak": "",
    "products/page/old/e2e/page.spec.ts": "AC-1", "products/page/e2e/page.spec.ts.bak": "",
  }));
  assert.equal(found.length, 2);
});

test("a file at the limit is fine", (t) => {
  const full = { ...agentFiles, "CLAUDE.md": "x\n".repeat(40), ".claude/skills/mine/SKILL.md": "x\n".repeat(60) };
  assert.deepEqual(agentFileProblems(tree(t, full)), []);
});

test("has nothing to say when everything is decided and nothing was learned", (t) => {
  const decided = Object.fromEntries(
    ["design-principles", "project-goals", "empirical-research"].map((name) => [`.claude/skills/${name}/SKILL.md`, ""]),
  );
  assert.equal(brief(tree(t, { ...decided, "brain/README.md": "# About" })), "");
});

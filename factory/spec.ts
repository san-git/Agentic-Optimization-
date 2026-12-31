import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";

const surfaces = ["web", "cli", "library", "service"] as const;
type Surface = (typeof surfaces)[number];

export type Spec = {
  name: string;
  surface: Surface;
  check: string;
  setup?: string;
  start?: string;
  criteria: string[];
};

const featureSections = ["Sub-features", "How to get to it (user POV)", "Driving it", "Gotchas"];

function sections(markdown: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const part of markdown.split(/^## /m).slice(1)) {
    const [title = "", ...body] = part.split("\n");
    found.set(title.trim(), body.join("\n").trim());
  }
  return found;
}

export function missingSections(markdown: string, required: string[]): string[] {
  const found = sections(markdown);
  return required.filter((title) => !found.get(title));
}

export function parseSpec(name: string, text: string): Spec {
  const fail = (why: string): never => {
    throw new Error(`specs/${name}.md: ${why}`);
  };
  if (!/^[a-z][a-z0-9-]*$/.test(name)) fail("use a kebab-case file name");
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!match) return fail("start with frontmatter between --- lines");
  const [, head = "", body = ""] = match;
  const fields = new Map<string, string>();
  for (const line of head.split("\n")) {
    const field = /^([a-z]+): *(\S.*)$/.exec(line);
    if (!field) return fail(`cannot read frontmatter line "${line}"`);
    if (!["surface", "check", "setup", "start"].includes(field[1]!)) fail(`unknown field "${field[1]}"`);
    fields.set(field[1]!, field[2]!.trim());
  }
  const surface = surfaces.find((known) => known === fields.get("surface"));
  if (!surface) return fail(`surface must be one of ${surfaces.join(", ")}`);
  const check = fields.get("check");
  if (!check) return fail("check must be the command that proves the product works");
  const start = fields.get("start");
  if (surface === "web" && !start) fail("a web spec needs a start command that listens on $PORT");

  const missing = missingSections(body, ["Goal", "Acceptance", "Out of scope"]);
  if (missing.length > 0) fail(`missing or empty section: ${missing.join(", ")}`);
  const lines = sections(body).get("Acceptance")!.split("\n").filter((line) => line.startsWith("- "));
  const criteria = lines.map((line, index) => {
    const id = `AC-${index + 1}`;
    if (!line.startsWith(`- ${id}: `)) fail(`acceptance line ${index + 1} must start with "- ${id}: "`);
    return id;
  });
  if (criteria.length === 0) fail("list at least one acceptance criterion");
  const setup = fields.get("setup");
  return { name, surface, check, criteria, ...(setup ? { setup } : {}), ...(start ? { start } : {}) };
}

export function loadSpec(root: string, name: string): Spec {
  return parseSpec(name, readFileSync(join(root, "specs", `${name}.md`), "utf8"));
}

export function specNames(root: string): string[] {
  return readdirSync(join(root, "specs"))
    .filter((file) => file.endsWith(".md") && file !== "README.md")
    .map((file) => basename(file, ".md"))
    .toSorted();
}

export function productNames(root: string): string[] {
  const dir = join(root, "products");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted();
}

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (["node_modules", "target", "dist", "build", ".venv"].includes(entry.name)) return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  });
}

/** Problems with a built product: untested criteria, or a web product with no feature map or browser test. */
export function productProblems(root: string, spec: Spec): string[] {
  const dir = join(root, "products", spec.name);
  const paths = files(dir).map((path) => relative(dir, path).split(sep).join("/"));
  const read = (path: string) => readFileSync(join(dir, path), "utf8");
  const tests = paths.filter((path) => /test|spec/i.test(path) && !path.endsWith(".md")).map(read).join("\n");
  const problems = spec.criteria
    .filter((id) => !new RegExp(`\\b${id}\\b`).test(tests))
    .map((id) => `products/${spec.name}: no test names ${id}`);
  if (spec.surface !== "web") return problems;

  const features = paths.filter((path) => /^features\/[^/]+\.md$/.test(path));
  if (features.length === 0) problems.push(`products/${spec.name}: add a feature map in features/*.md`);
  for (const path of features) {
    const missing = missingSections(read(path), featureSections);
    if (missing.length > 0) problems.push(`products/${spec.name}/${path}: missing section: ${missing.join(", ")}`);
  }
  if (!paths.some((path) => /^e2e\/.+\.spec\.ts$/.test(path))) {
    problems.push(`products/${spec.name}: add a Playwright test in e2e/*.spec.ts`);
  }
  return problems;
}

export function specProblems(root: string): string[] {
  const names = specNames(root);
  const built = productNames(root);
  const orphans = built.filter((name) => !names.includes(name)).map((name) => `products/${name}: no specs/${name}.md`);
  const rest = names.flatMap((name) => {
    try {
      const spec = loadSpec(root, name);
      return built.includes(name) ? productProblems(root, spec) : [];
    } catch (error) {
      return [(error as Error).message];
    }
  });
  return [...orphans, ...rest];
}

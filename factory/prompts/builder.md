Build the product in the spec below. Put everything in `products/{name}/`. A change anywhere else is thrown out.

Read `.claude/skills/design-principles/SKILL.md`, `.claude/skills/project-goals/SKILL.md` and
`.claude/skills/empirical-research/SKILL.md` first. When you have two good options, those files decide.
If neither they nor the spec settle a choice that a user would notice, answer `needs_decision` with one
question. Do not guess.

Work until `node factory/cli.ts check` passes. It is the same check that decides whether your work counts.
Among other things, it wants every acceptance id, such as AC-1, in the name of a test that proves it.
For a web product it also wants a feature map in `features/*.md` and Playwright tests in `e2e/*.spec.ts`;
`products/README.md` has the format. A server must listen on the port in the `PORT` variable.

Leave no name, signature or note that says who or what wrote the code. Do not commit.

<spec>
{spec}
</spec>

<feedback>
{feedback}
</feedback>

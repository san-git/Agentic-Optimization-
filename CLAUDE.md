# Build factory

Specs go in, tested products come out. Checks enforce the rules, so few are written here.

| To do this | Use |
| --- | --- |
| Settle how we choose, once | `/interview` |
| Turn an idea into a spec | `/spec` |
| Build a spec | `/build` |
| Get a change onto the trunk | `/land` |
| Turn a rule into a check | `/enforce` |
| Make a skill better, with proof | `/improve` |
| Understand old code before you touch it | `/how` |
| Work on the factory itself | `/poteto-mode` |

- Before you ask the user to choose, look in `design-principles`, `project-goals` and `empirical-research` under
  `.claude/skills/`. If the answer is not there, ask once and write it there.
- `npm run check` decides whether work is done. A pass on the same code is reused.
- pstack skills, such as `/how` and `/poteto-mode`, start only when the user types them. When one fits your task, read its
  `.claude/skills/<name>/SKILL.md` and follow it.
- `.claude/pstack/skills.json` lists the skills copied from pstack. Change those in `factory.config.json` and
  `factory/vendor-pstack.ts`, not in place.
- When a pstack skill allows more than this file or the user does, the stricter one wins. Ask before you push, post or
  spend money on something the user did not ask for.

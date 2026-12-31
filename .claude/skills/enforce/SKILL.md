---
name: enforce
description: Turn written rules into checks and prove that the checks catch bugs. Use for /enforce, after adding a rule to an agent file, when the same mistake happens twice, or when the user corrects you.
---

# Enforce

Read every rule in `CLAUDE.md` and the skills in `.claude/skills/` that `.claude/pstack/skills.json` does not list.
If a type, a lint rule or a test can enforce it, write that check and delete the text.

1. Use the first of these that works: make the mistake impossible to write, a type, a lint rule in
   `factory/lint/plugin.js` whose message names the fix, a test. Keep text only for judgment.
2. Plant the mistake: add it to `factory/plant-bugs.ts` and run `npm run plant-bugs`. It must be caught.
3. Run `npm run mutate`. Stryker breaks the code in many small ways. A survivor in code you touched needs a better test.
4. Show the user which check catches each planted bug.

Reach for more only when the product needs it, and add it inside the product:

- Rust code that talks over a network: [turmoil](https://github.com/tokio-rs/turmoil).
- Code that can never break, such as payments: TLA+ for the order of events, Lean for the logic. Use
  `/create-formal-verification-skill`.

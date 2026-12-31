---
name: interview
description: Interview the user to write or update the three decision files (design-principles, project-goals, empirical-research) that every builder reads before it asks a question. Use for /interview, when the factory reports "Undecided", or when a builder came back with needs_decision.
---

# Interview

Interview the user until you can write three one-page skills. Ask, don't guess.

1. Read the files that exist, and `brain/`. Never ask what they already answer.
2. Ask one to three questions at a time with `AskUserQuestion`. Offer real options taken from past
   choices in this repository or from the question a builder raised. Ask for an example when an answer is vague:
   "Which would you ship on Friday, the slower one that is right or the fast one that is almost right?"
3. Stop when you could settle the next ten forks without the user. Then read the drafts back and fix what they correct.
4. Write each file as `.claude/skills/<name>/SKILL.md`, at most 60 lines, with a `name` and `description` and these
   `##` sections:

| File | Sections |
| --- | --- |
| `design-principles` | `Tradeoffs` (X over Y, and when not), `Defaults` (language, libraries, layout), `Never` |
| `project-goals` | `Priorities` (in order), `How we measure each one` (a command or a number for each) |
| `empirical-research` | `When to test first`, `How to test an idea` (what to build, what result kills it) |

5. Look at every line under `Never`. If a type, a lint rule or a test can enforce it, follow `/enforce` for it.
6. Run `npm run check`.

If the user came with a single question from a builder, ask only that one, add the answer to the right file, and stop.

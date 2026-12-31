# Build factory

Write what you want in a spec. Two agents build it without seeing each other, two more try to break both results, and only a
change that passes on Linux, macOS and Windows reaches the trunk.

It follows the five steps from Lauren's ([poteto's](https://github.com/poteto)) agent setup: decide, enforce, split, land, improve.

## Start

You need Node 22.18 or newer, git, and [Claude Code](https://code.claude.com) signed in.

```bash
npm ci
npx playwright install chromium
npm run check
claude
```

Then, in Claude Code:

1. `/interview` settles how you choose, once. The factory refuses to build until this is done.
2. `/spec` turns an idea into `specs/<name>.md`.
3. `/build <name>` builds it into `products/<name>/`.
4. `/land` hands it to Lander.
5. `/improve`, at the end of the day.

`specs/tally.md` is a small sample to try first.

## What enforces what

| Rule | Enforced by |
| --- | --- |
| No building on guesses | `build` refuses while a decision file is missing. A builder that hits an open choice stops and asks |
| Agent files stay short | `check`: 40 lines for `CLAUDE.md`, 60 for a skill |
| 2 builders and 2 reviewers on 4 different models | `factory/config.ts` |
| Builders cannot see each other | Separate clones with no remote. They still share your machine, so this is not a sandbox |
| Reviewers do not know who wrote what | Neutral commits, and labels A and B shuffled for each reviewer |
| Only a bug you can reproduce blocks | The factory runs the reviewer's script itself, on a fresh copy |
| 2 rounds at most | `factory/config.ts` |
| A builder touches only its own product | `build` throws out a candidate that changes anything else |
| Every acceptance criterion has a test | `check` |
| No skipped tests, swallowed errors, `any`, or imports between products | oxlint, with two rules of our own in `factory/lint/` |
| The checks catch bugs | `npm run plant-bugs` plants 5. `npm run mutate` runs Stryker, which must kill 85% |
| The trunk holds only commits tested on 3 systems | Lander, plus the ruleset below |
| An edit to a skill stays only if it wins | `npm run factory -- ab <skill>` |

## Lander

Push a branch to `queue/<name>` and Lander takes it from there. It merges up to 3 changes, tests that exact commit on three
systems, and moves the trunk to it. If the test fails, it splits the group until it finds the bad change, moves that one to
`rejected/<name>` and lands the rest. It does not test a commit twice when an earlier failure already gives the answer.

Two settings on GitHub make it the only writer. Without them, anyone with write access can still push to the trunk.

1. Make a key with `ssh-keygen -t ed25519 -f lander -N ""`. Add `lander.pub` under **Settings > Deploy keys** with write
   access, and `lander` under **Settings > Secrets and variables > Actions** as `LANDER_DEPLOY_KEY`. Delete both files. The key
   also lets Lander land changes to the workflows, which GitHub's own token cannot do.
2. Under **Settings > Rules > Rulesets**, add a branch ruleset for `build-by-specs`. Turn on **Restrict updates**,
   **Restrict deletions** and **Block force pushes**, and add **Deploy keys** to the bypass list.

A run of the same code on the same system reuses the earlier pass. `npm run bench` measures the difference with
[hyperfine](https://github.com/sharkdp/hyperfine).

## Settings

`factory.config.json` holds the models, limits and the pstack version. All four default models are from Anthropic, because the
factory runs them through Claude Code. They share some blind spots that models from different vendors would not.

The agents run with a shell on your machine, in temporary folders. Each stops at `maxUsdPerAgent`.

## Where the tools went

| Tool | Here |
| --- | --- |
| [pstack](https://github.com/cursor/plugins/tree/main/pstack), with [how](https://github.com/poteto/how) | 60 skills in `.claude/skills/`, copied at a pinned commit by `npm run vendor:pstack`. MIT, see `.claude/pstack/LICENSE` |
| [oxc](https://github.com/oxc-project/oxc), [Stryker](https://github.com/stryker-mutator/stryker-js) | In `npm run check` and `npm run mutate` |
| [Playwright](https://github.com/microsoft/playwright), [Bombadil](https://github.com/antithesishq/bombadil) | For every web product: `npm run check` and `npm run factory -- fuzz`. Bombadil has no Windows version |
| [verification-skill-example](https://github.com/poteto/verification-skill-example) | The format of `products/<name>/features/` |
| [promptfoo](https://github.com/promptfoo/promptfoo) | Runs the A/B test. Downloaded on first use, about 700 MB |
| [brainmaxxing](https://github.com/poteto/brainmaxxing) | The idea, not the code: notes in `brain/`, listed at the start of each session |
| [noodle](https://github.com/poteto/noodle) | Not used. It merges to the main branch itself, and here only Lander does. `factory/build.ts` runs the team |
| [bors](https://github.com/rust-lang/bors) | The model for Lander, not a dependency |
| [turmoil](https://github.com/tokio-rs/turmoil), [TLA+](https://github.com/tlaplus/tlaplus), [Lean](https://github.com/leanprover/lean4) | Not installed. `/enforce` says when a product needs one |

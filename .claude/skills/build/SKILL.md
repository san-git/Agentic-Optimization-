---
name: build
description: Build a spec with 2 builders who cannot see each other and 2 blind reviewers on different models, then hand the winner to Lander. Use for /build <name>.
---

# Build

1. No `specs/<name>.md`? Use `/spec` first.
2. Run `npm run factory -- build <name>` in the background. It takes minutes to an hour and starts at least 4 agents.
   Tell the user the spending limit first: `maxUsdPerAgent` in `factory.config.json`, times 4 agents, times 2 rounds.
3. Read the report it names, then act on the outcome:
   - **ready**: check out the `built/...` branch, use the product yourself, and tell the user what you saw. When they
     want it on the trunk, follow `/land`.
   - **needs decision**: ask the user once with `/interview`, put the answer in a file, commit, build again.
   - **blocked**: show the reproduced bugs. Fix the spec if it is the problem. Do not raise `maxRounds`.

Do not build it yourself when the factory stops, and do not repair the winner by hand. Both skip the review.

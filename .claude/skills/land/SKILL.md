---
name: land
description: Hand a finished branch to Lander, the only writer to the trunk, and follow what happens to it. Use for /land, "merge this", or when a change came back as rejected/*.
---

# Land

Lander (`.github/workflows/lander.yml`) takes 3 changes or fewer, merges them, and tests that exact commit on Linux,
macOS and Windows. Red: it splits the group until it finds the bad change, sends that one back and lands the rest.

- From the factory: `npm run factory -- enqueue built/<name>-<run>`.
- Any other change: push your branch to `queue/<name>`.

Then watch the Lander run. A change that comes back is on `rejected/<name>`, and the run says why. Fix the cause there,
run `npm run check`, and push it to `queue/<name>` again. Never push to the trunk to get around a red queue.

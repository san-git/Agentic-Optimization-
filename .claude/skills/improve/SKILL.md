---
name: improve
description: Turn today's biggest annoyance into one skill edit, and keep it only if it wins a blind A/B test. Use for /improve, at the end of the day, or when a skill keeps producing the wrong thing.
---

# Improve

1. Find the biggest annoyance of the session. If a check can prevent it, use `/enforce` and stop.
2. If it is a fact worth keeping and not an instruction, write `brain/<topic>.md`: a `# ` title that says the whole lesson, then
   the evidence. Every session starts with those titles. Delete a note that turned out wrong.
3. Otherwise make one edit to one skill. Do not commit it.
4. Write at least 6 tasks in `evals/<skill>.json` if there are none: `[{ "task": "...", "criteria": "..." }]`. Take them from real
   sessions, include some where the skill already does well, and make them answerable in text. Write them before you see results.
5. Run `npm run factory -- ab <skill>`. It runs old and new on the same tasks, in both orders. Neither the agents nor the judge
   learn which is which.
6. It won: commit the edit with the score. It did not: delete the edit. Do not rerun the test to get a better score.

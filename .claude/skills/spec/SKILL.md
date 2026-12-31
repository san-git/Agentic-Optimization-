---
name: spec
description: Turn an idea into a spec the factory can build from, in specs/<name>.md. Use for /spec, "I want to build ...", or before /build when no spec exists.
---

# Spec

Write `specs/<name>.md`. `specs/README.md` has the format, and `npm run check` tells you when it is wrong.

1. Say back who it is for and what changes for them. Read the three decision files, and ask only what they leave open.
2. Write each acceptance criterion as something a stranger could check from outside: an action, then what they see.
   "AC-2: a second click within a second does not send the form twice", not "AC-2: robust submit handling".
3. Cover the empty state, the wrong input and the restart, or name them in `Out of scope`.
4. Keep it to about seven criteria. More than that is two specs.
5. Show the user the criteria, then commit the spec. Builders work from the last commit.

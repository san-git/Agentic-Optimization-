# Specs

One file per product. `specs/<name>.md` builds `products/<name>/`. `npm run check` rejects a spec that does not follow this.

```markdown
---
surface: web
setup: npm ci
check: node --test
start: node server.js
---
# Title

## Goal

Who it is for and what changes for them.

## Acceptance

- AC-1: an action, then what a person sees
- AC-2: ...

## Out of scope

What builders must not add.
```

| Field | Meaning |
| --- | --- |
| `surface` | `web`, `cli`, `library` or `service` |
| `check` | Command that proves the product works, run in `products/<name>/` on Linux, macOS and Windows |
| `setup` | Optional. Command that installs what the product needs |
| `start` | For `web`. Starts the server on `$PORT` |

Any language works. If it is not on GitHub's runners already, add its setup step to `.github/workflows/test-commit.yml`.

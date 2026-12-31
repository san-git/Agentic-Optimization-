# Products

Each folder is one product, built from the spec with the same name. A product imports nothing from the factory or from
another product, and every acceptance id appears in the name of a test that proves it.

A web product also has:

- `e2e/*.spec.ts`: Playwright tests that act like a user. Import `@playwright/test` and use paths such as `page.goto("/")`.
  The factory starts the server.
- `features/*.md`: a map of everything a user can do, one file per area. Each file has these four sections:

```markdown
# Area

## Sub-features

- short-name: what the user can do

## How to get to it (user POV)

Where a person finds it, every entry point.

## Driving it

How a test reaches it: roles, labels, URLs, and what proves it worked.

## Gotchas

What looks right and is not.
```

For a bigger app, `/create-verification-skill` makes a skill that drives it.

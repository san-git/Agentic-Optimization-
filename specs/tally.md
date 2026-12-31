---
surface: web
check: node --test
start: node server.js
---
# Tally

The sample product. It shows the whole line working on something small. Delete it and `products/tally/` when you like.

## Goal

A person at a door counts visitors on one page, and does not lose the count when the page reloads.

## Acceptance

- AC-1: the page opens with a count of 0
- AC-2: the "Add one" button raises the count by one, and "Take one away" lowers it by one
- AC-3: the count never goes below 0
- AC-4: after a reload, the count is what it was before
- AC-5: "Reset" asks for confirmation. Yes sets the count to 0, no leaves it alone
- AC-6: a damaged saved count is treated as 0, and the page still works

## Out of scope

Accounts, more than one counter, sharing between devices, npm packages.

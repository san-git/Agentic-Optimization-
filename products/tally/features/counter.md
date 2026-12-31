# Counter

## Sub-features

- add: raise the count by one
- take-away: lower the count by one, never below 0
- reset: set the count to 0 after confirming
- keep: see the same count after a reload, and in every open tab
- warn: be told when the saved count is damaged or the count cannot be saved

## How to get to it (user POV)

Open `/`. Everything is on that one page.

## Driving it

- Count: label "Count". Its text is the number.
- Buttons: "Add one", "Take one away", "Reset".
- Reset opens the browser's own confirm dialog. Accept is yes, dismiss is no.
- Warnings: role `alert`, empty when all is well.
- Saved count: `localStorage["tally-count"]`, a whole number as text. Reload to prove that it was kept.

## Gotchas

- Playwright dismisses dialogs that have no handler, so Reset then looks as if it does nothing.
- The saved count belongs to the address, port included. Another port starts at 0.
- The damaged value stays in storage until the next change to the count.

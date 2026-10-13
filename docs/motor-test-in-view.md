# The motor test's card in view: every case

What keeping the motor test's card in view would cost, stage by stage and window by window, for the
open decision in [plan.md](plan.md), Open decisions. Measured in October 2026, on the stage as
milestone 8 fits it to every window size. The stage's layout moves these numbers, so they are
measured again before the decision is made.

Kept in view, the card leaves Polling rate and Motion in place in 7 of the 12 PlayStation and
Nintendo cases: every one at 1920×1080, and the PlayStation stage at 1440×900 with the details panel
hidden. There it stands in a row of its own over the others, and the drawing is 178 to 208 px
shorter. In the other 5, Polling rate and Motion step aside for as long as the card shows. On
Xbox's stage, whose pad has neither card, the card adds a row over Sticks and Buttons, and the
drawing is 120 to 132 px shorter.

| Stage | Window | Details panel | Arrangement | Polling rate and Motion | Drawing, px tall | Cards' scale |
| --- | --- | --- | --- | --- | --- | --- |
| PlayStation | 1440×900 | Hidden | In one row | Stay | 509 → 301 | 1.00 |
| PlayStation | 1440×900 | Docked | Beside the drawing | Step aside | 393 | 1.00 |
| PlayStation | 1440×900 | Widened | Two to a row | Step aside | 286 → 328 | 1.00 |
| PlayStation | 1920×1080 | Hidden | In one row | Stay | 689 → 481 | 1.00 |
| PlayStation | 1920×1080 | Docked | In one row | Stay | 689 → 481 | 1.00 |
| PlayStation | 1920×1080 | Widened | In one row | Stay | 689 → 481 | 1.00 |
| Nintendo | 1440×900 | Hidden | In one row | Step aside | 459 | 1.00 |
| Nintendo | 1440×900 | Docked | Beside the drawing | Step aside | 422 | 1.00 |
| Nintendo | 1440×900 | Widened | Beside the drawing | Step aside | 331 | 0.88 |
| Nintendo | 1920×1080 | Hidden | In one row | Stay | 639 → 461 | 1.00 |
| Nintendo | 1920×1080 | Docked | In one row | Stay | 639 → 461 | 1.00 |
| Nintendo | 1920×1080 | Widened | In one row | Stay | 639 → 461 | 1.00 |
| Xbox | 1440×900 | Hidden | Two to a row | – | 493 → 361 | 1.12 → 1.00 |
| Xbox | 1440×900 | Docked | Two to a row | – | 493 → 361 | 1.12 → 1.00 |
| Xbox | 1440×900 | Widened | Two to a row | – | 493 → 361 | 1.12 → 1.00 |
| Xbox | 1920×1080 | Hidden | Two to a row | – | 614 → 494 | 1.40 → 1.13 |
| Xbox | 1920×1080 | Docked | Two to a row | – | 614 → 494 | 1.40 → 1.13 |
| Xbox | 1920×1080 | Widened | Two to a row | – | 614 → 494 | 1.40 → 1.13 |

An arrow reads from the stage as it opens, the motor test closed, to the stage with the card kept
in view; a single value is the same either way. The arrangement is the same either way in every
case, and no case scrolls. Where Polling rate and Motion step aside, the card stands where a panel's
card stands: first, under the drawing, beside the drawing as on a laptop, or over the others two to
a row; on Nintendo's stage at 1440×900 with the panel hidden, its taller heading leaves too little
room for a row of its own.

## How it was measured

- **The site:** built and served as the end-to-end tests serve it, in Playwright's Chromium, one
  device pixel to a CSS pixel, at 1440×900 and 1920×1080, with the details panel hidden, docked, and
  docked and widened to 576 px.
- **The pads:** the end-to-end tests' fakes. For the PlayStation and Nintendo stages, a DualSense
  and a Switch Pro Controller read through WebHID; for Xbox's, an Xbox Wireless Controller read
  through the Gamepad API, with an actuator that plays the dual rumble and the trigger motors, as
  Chrome gives one.
- **The motor test closed:** the stage shown at 1200×800, then brought to each window size.
- **The card in view:** Vibrate pressed at 1200×800 and its button hidden, as it would be gone from
  the pad tools; then the window brought to each size by way of one 40 px smaller in each direction,
  so the stage lays itself out with the card from the start rather than as a card opened in place.
- **What is read:** once the stage stands still, how its cards stand, the height of the drawing's
  frame, the stage's `--scale` to two decimals, which of Polling rate and Motion show, and how far
  the stage scrolls.

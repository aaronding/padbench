# Controller models

The hand-edited records `just models` reads, beside SDL's lists, SDL_GameControllerDB and usb.ids,
to write `web/static/models.json`, by which the page recognises controllers (see Model matching in
[docs/plan.md](../../docs/plan.md)). Run `just models` after changing any file here, and commit
what it writes with the change. The website's tests check these files offline, and fail when
`models.json` is behind them.

## `overrides.json`: corrections to the lists

| Field      | Holds                                                                                                                                                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `makers`   | The maker behind a vendor id, by its four hex digits, where usb.ids lacks it or names it otherwise than players do: `"0e6f": "PDP"`, where usb.ids says Logic3. `null` names no maker, for a vendor id several makers' pads carry, such as `24c6`             |
| `ignore`   | Vendor ids that stand for no maker, such as `0000` and `ffff`: their ids and makers are left out                                                                                                                                                              |
| `ids`      | Corrections to what the lists say of one `vvvv:pppp`, and why, in `note`                                                                                                                                                                                      |
| `hints`    | Names that propose a layout for a pad no id or record places, as regular expressions matched ignoring case, such as `leverless`: matched against the name a pad reports, and by the generator against the name the lists give its ids, unless they are copied |
| `generic`  | Names too common to say which pad reports them, such as `Controller`: never enough to name a model alone, nor to settle which pad a copied id is                                                                                                              |
| `prefixes` | Makers' names a browser puts before a pad's own, as Chrome on Linux does with the USB maker's: a name is compared with the common ones without them                                                                                                           |

Each entry in `ids` can set:

- `copied`: other products present these ids too, as copies, as a mode of a multi-mode board, or
  as a chip or board several makers use. They never name a model by themselves: the pad's name
  settles which it is, or the player does, through "Which pad is this?", and until then it is
  shown as presenting as the product that owns them.
- `name`: the name to show for the ids, or `null` to drop the lists' own.
- `layout`: the layout to propose, or `null` to drop SDL's, for pads SDL lists only as a console's
  pad, such as fight pads.
- `family`: the family to take, or `null` to drop SDL's (see below).
- `controls`: the maps that name the numbered controls of every pad presenting the ids (see Maps
  of numbered controls), for ids whose report every such pad sends, as the pads presenting a
  DualShock 4's `054c:09cc` send its report, which a PS4 reads.

## One record per curated pad

Each pad padbench knows by name is a file named by its model id, `sony-dualsense.json`, which the
page and the answers to "Which pad is this?" use:

| Field           | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `brand`, `name` | The maker, and the model as printed on it or its box, never translated                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `layout`        | How it is drawn: `pad`, `fight-pad`, `arcade` or `leverless`. Left out for a board that goes into any case, such as GP2040-CE, whose layout the player picks. Never `leverless-keys`, which nothing a board reports sets apart, so only the picker chooses it                                                                                                                                                                                                                                                        |
| `labels`        | The label set printed on it, `xbox`, `playstation` or `nintendo`; left out where nothing is printed, and each mode's family gives it                                                                                                                                                                                                                                                                                                                                                                                 |
| `family`        | The family it belongs to (below), for a match by its name alone                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `extras`        | The controls it has beyond a standard pad's face buttons, shoulders and triggers, back, start, guide, stick clicks and d-pad: `misc1` to `misc6`, `touchpad`, and the paddles `left_paddle1`, `right_paddle1`, `left_paddle2` and `right_paddle2`. The guided capture asks for each, and an arcade stick or a leverless board with `touchpad` is drawn with its touchpad's button while its buttons are only numbered, before any map names them                                                                     |
| `ids`           | Every way it presents itself: `id` (`vvvv:pppp`), and where they apply, `mode` (the family it presents as in that mode), `bus` (`usb`, `bluetooth` or `dongle`), `labels` (where one mode prints others), `copied` (ids that are not its own: another product's, or shared by several), `names` (patterns of that mode's own name, on each entry where the record lists the same ids in several modes, so the name picks the mode) and `controls` (the maps that name the numbered controls the mode reports, below) |
| `names`         | Regular expressions its reported names match, ignoring case, as the browsers and the engine report them                                                                                                                                                                                                                                                                                                                                                                                                              |

Families are what a pad presents itself as: `xinput` (an Xbox 360 controller), `xbox-one`, `ps3`,
`ps4`, `ps5`, `switch` (a Switch pad that is not a Pro Controller), `switch-pro`, `switch-2`,
`joy-con`, `steam`, and for generic devices `hid`, `keyboard` and `sinput`. A record's `family` is
also the one whose words it prints: a PS4 pad's Share, a PS3 pad's Select and Start.

## Maps of numbered controls

A pad read through its report descriptor, as a generic HID pad is, reports numbered buttons and
axes (see Model matching in the plan). An `ids` entry's `controls` names them, for each numbering
it applies to: `hid`, the generic decoder's, which WebHID and the engine share, and which the
Gamepad API gives a pad with no standard layout in Chrome and Edge on Windows and macOS and in
Firefox on Windows; and `firefox-mac`, Firefox's on the Mac, its buttons in the same order where
they run from Button 1 with no gap, and its axes the descriptor's X to Rz in the order it declares
them, from `axis0`, whatever their usage. Each map holds:

- `map`: for each control it names, by its id in `web/src/lib/input/contract.ts`, the numbered
  button or axis behind it, `button0` for Button 1 and `axis0` for X, with `~` after an axis that
  runs the other way from SDL's: `"lefty": "axis1~"`. A trigger named from a button reads as fully
  pulled or let go. One named from half an axis, `+` after it for the half above the axis's middle
  and `-` for the half below, rests at the middle and is pulled all the way at the end:
  `"left_trigger": "axis2+"`, as Windows puts both of an Xbox pad's triggers on Z.
- `repeats`: numbered buttons that only repeat a named control, such as the four some pads report
  beside their hat for the d-pad. They are left out, so a press shows once.
- `ranges`: for an axis the pad's control covers only part of, where its minimum, rest and maximum
  fall, as fractions of the numbered axis's range, 0 its minimum and 1 its maximum, before a `~`
  turns it round: `"leftx": [0.15, 0.5, 0.85]`, as a Switch 2 Pro Controller's sticks cover about
  615 to 3481 of their 12 bits, the Switch Pro Controller's default range. The axis is declared
  with that range, as assumed, and still reads past it, so the Sticks card measures a stick against
  what such a pad reaches rather than against bits it never uses, and marks what it measures as
  estimates, since the range stands in for the pad's own calibration. A source that reads that
  calibration, as its decoder does, has no need of it, so a record gives ranges only to a pad whose
  calibration padbench reads elsewhere, through WebHID or the app, which the Sticks card's note
  points to.

- `unverified`: `"players"`, for a map taken from the maps players' checks of every control sent
  padbench.com, which `just checks --maps` lists: a player's map, which no capture of the pad has
  checked, since one wrong press makes a wrong map. Review the submitted maps and their browser
  and system offline, and take one judged sound, marked so: Copy details and Feedback then say the
  pad's names are an unverified map from players' checks. A capture of the pad that checks it takes
  the mark away.

What a map leaves out keeps its number. A map comes from a guided capture of the pad, which works it
out at its end, or from the maker's firmware or documentation, or, marked `unverified`, from
players' checks; the captures of the pad in `shared/fixtures/hid/` check it. A record gives a mode's
map once, under the ids it was made from:
it names the record's other ids in that mode and over that connection that have no map, and ids
the record lacks whose pad its name or the player's answer settles, wherever the pad is read
through its descriptor and that declares every control the map names, each at the usage its number
stands for (see Model matching in the plan). Where every pad presenting a pair of ids sends the
same report, as pads presenting a DualShock 4's do, the override file gives the ids the map, which
names the pad whichever it is, until a record recognition settles on has its own. Where neither has
one, SDL_GameControllerDB's Windows mapping for the ids, where it agrees and the ids are not
copied, is written into `models.json` as `sdl`.

A name pattern should match the whole name, `^...$`, allowing for what browsers add: Chrome on
Linux puts the USB maker's name first, as in `Sony Interactive Entertainment DualSense Wireless
Controller`. Every id and name in a record comes from a source that can be checked: SDL's lists,
Linux's drivers, usb.ids, SDL_GameControllerDB, the maker's firmware or manual, or padbench's own
captures in `shared/fixtures/`.

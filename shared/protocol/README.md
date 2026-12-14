# Engine protocol samples

Lines of the engine's JSON-lines protocol. The TypeScript tests (`web/`), the C# tests (`engine/`)
and the host's tests (`desktop/`) read them in place, so every side is tested against the same
bytes. The protocol itself, with every rule these files pin, is defined in
`web/src/lib/input/contract.ts`; see [docs/plan.md](../../docs/plan.md), Engine messages.

| Folder | Holds | Tests |
|---|---|---|
| `messages/` | Engine-to-UI sessions, each starting with a `hello`, so every `device` line comes before the lines that name it | The TypeScript line parser, fed each whole file, accepts every line. The C# records round-trip every line |
| `commands/` | UI-to-engine commands, one per line; `at-limit.jsonl` is exactly the longest line allowed | The engine's stdin parser accepts every line. The host's `engine_send` accepts exactly the lines of page commands (`clock`, `stream`, `keyboard`, `rumble`, `light`, `trigger` and `tone`), and the host writes `attach` and `detach` as these lines do. The keyboard commands in `keyboard.jsonl` map, between them, exactly the contract's `KEY_CODES` and `KEYBOARD_CONTROLS`, which the TypeScript, C# and host tests each check against their own lists |
| `invalid/messages/` | Engine sessions whose last line is wrong, for the reason the file's name gives. Every line before it is valid | The TypeScript line parser, fed the whole file, rejects the last line and nothing before it |
| `invalid/commands/` | Commands that are wrong, one file per mistake, and `answers.json`, the answer the engine must give each: an `ack` with its `req` and code, or a `log` line with its code | The engine's stdin parser rejects every line with that answer. The host's `engine_send` rejects every one of them it can be given, which leaves out the blank and over-long lines |
| `thinning/` | A device's axes, the rows it reported, and the rows that must go out after thinning, one case a file: an 8 kHz pad at rest, a stick swept and a trigger pulled across a window, a press and release inside one, and a pad slower than a window; and in the same form with `touch` or `motion` in place of `axes`, a tap inside one window (from the contacts in `state`) and motion at 1 kHz | The engine's thinning, given each file's rows, keeps exactly its `thinned` rows |

Every `.jsonl` file ends with a newline, and every line before it is one line of the protocol, an empty
line included. Round-tripping compares JSON values (C#'s `JsonNode.DeepEquals`, serde's `Value`),
not bytes, so key order and spacing are free, but an optional field written as `null` fails,
since the samples omit it.

The closed lists are pinned across `messages/`: the values used for each one (the reason codes
in `ack` and `log` lines, `bus`, rate kinds, `reportRate`, `stream`, log levels,
`buttonChanges.kind`, what `caps` says of touch, motion, battery, rumble, the light bar, the player
lights and the triggers, the battery's status, and the touch sensors a device declares) are
exactly the contract's list, and exactly the C# enum's. So a value added on one side and not the other fails a test.

`messages/hid.jsonl` is a DualSense over USB, its device line the declaration both decoders are
held to, with its state and reports taken from the USB capture in `shared/fixtures/hid/`, beside
one over Bluetooth in its reduced mode, whose touch, motion and battery come only after a switch.
`messages/generic.jsonl` is the HORI Fighting Stick α over USB in its PS4 and PS5 modes, which the
generic decoder reads by the items its descriptor declares: each device line, from the items its
capture in `shared/fixtures/hid/` keeps, is the declaration both generic decoders, WebHID's and the
engine's, are held to, with its state and reports taken from that capture, then a press in each
mode, the PS4 mode's ✕ and the PS5 mode's L2 pulled all the way, its axis with the button that
repeats it.
`messages/extras.jsonl` carries touch and motion rows and battery readings through every status.
`messages/keyboard.jsonl` is keyboard capture turned on, given a new map and turned off, each
answered as the `keyboard` command promises, and a page attaching while capture is on.

`commands/rumble.jsonl` holds rumbles at 0.8 on both motors, at each motor's extremes and the
shortest and longest durations, and a stop, with both motors at 0; then the trigger motors, one
named alone, both with a grip's, at their extremes, and a stop naming all four.
`messages/rumble.jsonl` answers rumbles: an XInput pad's rumble and stop, acked; a rumble for a
generic HID pad, whose `caps.rumble` is `none`, acked as invalid after the `log` line saying why;
and one for a device the engine does not have, acked as invalid with no `log` line. The device
lines across `messages/` say `rumble` as the engine does: `write` for an XInput pad and a DualSense
over USB, `after_switch` for a Bluetooth DualSense in its reduced mode, whose write switches it,
and `none` for the keyboard and a generic HID pad; the others leave it out, as an engine older than
0.6 does. `messages/trigger-rumble.jsonl` is an Xbox Wireless Controller through XInput and an
Xbox One pad over Bluetooth, each with `caps.triggerRumble` `none`: the first's trigger motors are
refused, after the `log` line saying why, until the engine finds the interface they are written
through, when its device line goes again under the same id with `write`, and they are then set and
stopped, acked; the second's, named beside its grips', are acked as invalid after the `log` line,
and its grips alone are acked. The device lines in the other files leave `triggerRumble` out, as an
engine older than 0.10 does.

`commands/lights.jsonl` sets a light bar's colour, the player lights, both at once and both at
their extremes, and an effect on the right trigger, the left and both, the last line with its keys
in another order; then a Switch Pro Controller's Home ring alone, at its brightest, its player
lights with those that flash, and all three, the most of four lights flashing and the ring out.
`messages/lights.jsonl` answers lights and trigger effects: four pads whose
`caps` between them say every answer for `light`, `players` and `triggers` (a DualSense over USB,
which takes all three; a DualShock 4 over Bluetooth in its reduced mode, whose light bar its write
switches, and which has no player lights or trigger effects; a DualSense over Bluetooth in its
reduced mode, whose writes all switch it; and an XInput pad, which has none of them); then the
writes the DualSense and the DualShock 4 take, acked; one each the DualShock 4 cannot take, acked
as invalid after the `log` line saying why; and one for a device the engine does not have, acked
as invalid with no `log` line. The device lines in the other files leave these three out, as an
engine older than 0.8 does.

`commands/tones.jsonl` plays a tone on the left, the right and both actuators, at the lowest and the
highest frequencies and the most amplitude, for the shortest and the longest durations, then a stop,
with an amplitude of 0, and a last line with its keys in another order. `messages/switch-pro.jsonl`
is a genuine Switch Pro Controller over USB after Chrome's handshake, which lit its first player
light, declared as the engine declares the pad once its handshake has read its calibration, its
sticks `calibrated`, the colours it stores, grips included, and what its player lights show; beside
a copy over USB whose memory is blank, so it stores no colours and its sticks no calibration, which
are declared with the default range, `assumed`, and which never answered the read of its player
lights, declared with nothing in its state; and an XInput pad, which has no Home ring or tones. Then
the light and tone commands the two Switch pads take, acked; a batch on each carrying `l`, the
genuine pad's lights changed, flashing among them, and the copy's first answer, each with the reply
that said it, passed on raw; and a tone and a Home ring for the XInput pad, each acked as invalid
after the `log` line saying why. Last, the genuine pad's full stream is asked for, and it is
declared again under its id, with the colours it stores, before the ack. The device lines in the
other files leave `home`, `tones` and `playerLights` out, as an engine older than 0.9 does.

`messages/steam.jsonl` is a Steam Controller over USB, read through its vendor-defined collection,
as the engine declares it: its two trackpads one touch declaration of two surfaces, `surfaces` 2,
one contact each, which a UI that speaks 0.11 skips, and its touch sensors, `capsense`, the four
SDL names, which a UI that speaks 0.12 skips. It is declared from its battery's report, which
comes first, so its state holds no finger down, its motion at 0 and no touch sensor touched, with
the battery's level and status; then its state at rest, with a motion row, and a finger on each
trackpad, then the right lifted, each a touch row; then its left grip held and its right stick's
top touched with it, a `k` row each, beside the latest report. The touch declarations in the
other files leave `surfaces` out, as an engine older than 0.12 does, and their device lines
`capsense`, as one older than 0.13 does and one for a pad with no touch sensors does.
`invalid/messages/touch-surfaces-uneven.jsonl` declares three contacts on two surfaces, which do
not share them evenly. The `capsense` files in `invalid/messages/` declare a sensor SDL does not
name, or one twice; declare touch sensors the caps do not say are read, or leave them out of the
state, or put them in the state undeclared; and send `k` from a device that declares none, or
rows that are too long, go back in time or name a sensor beyond those declared.

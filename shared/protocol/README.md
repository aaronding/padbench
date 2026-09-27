# Engine protocol samples

Lines of the engine's JSON-lines protocol. The TypeScript tests (`web/`), the C# tests (`engine/`)
and the host's tests (`desktop/`) read them in place, so every side is tested against the same
bytes. The protocol itself, with every rule these files pin, is defined in
`web/src/lib/input/contract.ts`; see [docs/plan.md](../../docs/plan.md), Engine messages.

| Folder | Holds | Tests |
|---|---|---|
| `messages/` | Engine-to-UI sessions, each starting with a `hello`, so every `device` line comes before the lines that name it | The TypeScript line parser, fed each whole file, accepts every line. The C# records round-trip every line |
| `commands/` | UI-to-engine commands, one per line; `at-limit.jsonl` is exactly the longest line allowed | The engine's stdin parser accepts every line. The host's `engine_send` accepts exactly the lines of page commands (`clock`, `stream` and `keyboard`), and the host writes `attach` and `detach` as these lines do. The keyboard commands in `keyboard.jsonl` map, between them, exactly the contract's `KEY_CODES` and `KEYBOARD_CONTROLS`, which the TypeScript, C# and host tests each check against their own lists |
| `invalid/messages/` | Engine sessions whose last line is wrong, for the reason the file's name gives. Every line before it is valid | The TypeScript line parser, fed the whole file, rejects the last line and nothing before it |
| `invalid/commands/` | Commands that are wrong, one file per mistake, and `answers.json`, the answer the engine must give each: an `ack` with its `req` and code, or a `log` line with its code | The engine's stdin parser rejects every line with that answer. The host's `engine_send` rejects every one of them it can be given, which leaves out the blank and over-long lines |
| `thinning/` | A device's axes, the rows it reported, and the rows that must go out after thinning, one case a file: an 8 kHz pad at rest, a stick swept and a trigger pulled across a window, a press and release inside one, and a pad slower than a window; and in the same form with `touch` or `motion` in place of `axes`, a tap inside one window (from the contacts in `state`) and motion at 1 kHz | The engine's thinning, given each file's rows, keeps exactly its `thinned` rows |

Every `.jsonl` file ends with a newline, and every line before it is one line of the protocol, an empty
line included. Round-tripping compares JSON values (C#'s `JsonNode.DeepEquals`, serde's `Value`),
not bytes, so key order and spacing are free, but an optional field written as `null` fails,
since the samples omit it.

The closed lists are pinned across `messages/`: the values used for each one (the reason codes
in `ack` and `log` lines, `bus`, rate kinds, `reportRate`, `stream`, log levels,
`buttonChanges.kind`, what `caps` says of touch, motion and battery, and the battery's status)
are exactly the contract's list, and exactly the C# enum's. So a value added on one side and not
the other fails a test.

`messages/hid.jsonl` is a DualSense over USB, its device line the declaration both decoders are
held to, with its state and reports taken from the USB capture in `shared/fixtures/hid/`, beside
one over Bluetooth in its reduced mode, whose touch, motion and battery come only after a switch.
`messages/extras.jsonl` carries touch and motion rows and battery readings through every status.
`messages/keyboard.jsonl` is keyboard capture turned on, given a new map and turned off, each
answered as the `keyboard` command promises, and a page attaching while capture is on.

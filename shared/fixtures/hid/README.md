# HID report captures

Input reports recorded from real controllers with the guided capture, each labelled with the
control the person holding the pad was asked to hold. The labels come from that person, never
from a decoder, so the decoders are tested against the pad rather than against themselves. The
website's tests (`web/src/lib/input/hid/fixtures.test.ts`) and the engine's
(`engine/Engine.Tests/CaptureTests.cs`) read them in place, by the same rules. See
[docs/plan.md](../../../docs/plan.md), WebHID: opt-in, pad by pad.

## Making one

1. In Chrome or Edge, read the pad through WebHID, chosen in its pad tools, or in the Windows
   app, where the engine reads it; open **Raw reports** in its Controller tab, and choose **Start
   a guided capture**. Capture the pad as it comes: a setting that swaps its buttons, such as a
   Nintendo layout, has it report another pad's, so turn it off first.
2. Leave the pad alone for a second while it records the pad at rest. Then do what each step
   asks and keep holding: it notices, records a second of it, and moves on once you let go. If it
   does not notice, choose **Record now** while you hold, which refuses a step whose reports did
   not change from rest. Skip what the pad does not have.
3. **Save the capture.** The file is named `<vvvv>-<pppp>-<bus>-<date>.json`, and goes in the
   folder `<vvvv>-<pppp>-<bus>/` here: the pad's USB vendor and product ids in lowercase hex, and
   how it was connected (`usb` or `bluetooth`), or `unknown` for a pad whose descriptor and record
   do not say, which the person can say when they attach it. One folder can hold several
   captures; a second one made the same day is renamed with a suffix saying what it adds, such as
   `-app` for one made in the app, and one of a pad presenting another's ids with one saying which
   pad it is, such as `-tarantula-pro`, since the name it reports may not.

## What a file holds

JSON, version 2 (`padbench_capture`); version 1, which has no `items`, is still read:

- `date`: the day it was captured.
- `device`: `vendor` and `product` as four hex digits; `name`, as the pad reports it; `bus`,
  which padbench takes from the report descriptor, or for a pad whose descriptor does not say,
  as a generic pad's does not, from the pad's record; and `collections`, what WebHID or the
  engine reported of the descriptor: each top-level collection's usage page and usage, the input
  reports it declares, as `[id, bytes after the id]`, and `items`, the input items of those
  reports, in the descriptor's order, padding included. Each item gives its `reportId`,
  `reportSize` in bits and `reportCount`; its usages, as `usages` or as `usageMinimum` and
  `usageMaximum`, each with its usage page in the high 16 bits; its `logicalMinimum` and
  `logicalMaximum`; and whether it `isConstant`, `isArray`, `isAbsolute` and `hasNull`. The
  generic decoder reads the pad from them, as it did when the pad was captured.
- `steps`, in the order they were recorded; skipped steps are left out. Each has a `key` (`rest`,
  a button's id, or an axis's id and `_min` or `_max`), the `buttons` held (none, or one), the
  `axes` held at an end (`min`, a stick's left or up, since its raw value grows downward; `max`,
  its right or down, or a trigger pulled all the way), and `reports`: up to four of each report id
  from the second recorded (for a held control, from that second's second half, once it has
  settled at its end), each as its `id` and its `data` in hexadecimal, from the first byte
  after the id.

Ids are SDL's names for gamepad controls, as in `web/src/lib/input/contract.ts`. They name what
the person held, whatever numbers a generic pad gives it.

## What a decoder must give

For every report of every step, decoded with the format its id, its length and the bus choose
(any bus, for a generic pad), and for a generic pad named by the map its record gives, or its
ids, or failing both, SDL_GameControllerDB's (see `web/models/README.md`):

- The report is not damaged (a Bluetooth report's checksum matches).
- Of the buttons the format declares, exactly the step's buttons read as held. A control the
  format does not carry, such as Mute in a Bluetooth DualSense's reduced report, must light no
  other.
- An axis the step holds at an end is at least 0.8 of the way there, from -1 to 1 for a stick and
  0 to 1 for a trigger.
- Every other axis is short of 0.8, so a stick read as the wrong axis is caught. At rest, sticks
  are within 0.25 of centre, which a drifting stick stays inside, and triggers within 0.1.
- Where the format carries a touchpad: at rest no finger is on it, and in the touchpad's step at
  least one is, within the surface it declares.
- Where it carries motion sensors: the accelerometer reads between 0.7 and 1.3 g, and each
  gyroscope axis under 60 degrees a second, by the full scale the format declares, since the pad
  is held still through every step. A sensor read from the wrong bytes fails this. The
  accelerometer's room is for a pad copying another's report, whose sensor may read at another
  scale: the Tarantula Pro's reads 1.13 to 1.19 g held still, by the DualShock 4's.
- Where it carries a battery: a status padbench can read, never `unknown`.
- The bus the descriptor gives is the bus the capture was made on, where it gives one.
- A generic pad's map names every control its steps hold, so a capture checks its pad's map too.
  Controls the map leaves numbered are not checked, since nothing says what they are, nor the
  buttons it lists as repeats.

The maps are the page's, so the engine's tests check a generic pad's captures by the rules that
need none: every report reads, with the format its id and length choose, and the d-pad its hat
gives is held exactly in its own steps. The device lines in
`shared/protocol/messages/generic.jsonl` hold both generic decoders to numbering and reading a pad
alike.

Captures of pads padbench cannot decode yet stay here for the decoder that comes later, only the
folder they are in checked until then; and those of a generic pad no map names wait for its
record's map, which the capture itself gives (see Model matching in the plan), the website's tests
checking only their folder meanwhile.

## Output reports

`dualsense-output.json` and `dualshock4-output.json`, beside the folders, hold reports that write
to a DualSense and a DualShock 4, which the engine's (`engine/Engine.Tests/DualSenseTests.cs`) and
WebHID's must build byte for byte. They are written from Linux's hid-playstation and SDL's drivers
rather than captured, the light, trigger and DualShock 4 ones by a script independent of either,
and the Bluetooth ones' CRC-32 was checked with Python's `zlib.crc32`. Each gives its `bus`; its
`sequence`, how many reports went to the pad before it; what padbench has set on the pad: the
`strong` and `weak` magnitudes, from 0 to 65535, the `light` bar's red, green and blue, the
`players` lights as a bit each from the left, and the `left` and `right` triggers' effects in
hexadecimal; the `parts` the write is for, the motors where it gives none, `setup`, which hands a
DualSense's light bar over before its first colour, or `audio`, the report that sets nothing, which
hands a DualSense's actuators back from its rumble to its audio; and the whole `report` in
hexadecimal, its id first, at its own length: 48 bytes over USB and 78 over Bluetooth for a
DualSense, 32 and 78 for a DualShock 4, before any padding Windows asks for. The DualSense's rumble
reports, in `reports`, say too whether the pad takes the second rumble (`vibration2`, from firmware
update version 0x0224); its light reports are in `lights`, its trigger reports in `triggers`, and
its hand-backs to its audio in `audio`. Both pads' rumble reports include each motor alone, as the
vibration test plays them: the strong, the left motor, with the weak at 0, and the other way round;
and each alone at strengths of the motor test's, a twentieth, three tenths and nineteen twentieths
among them, where a pad takes the top byte of the 16-bit magnitude, as Linux and the engine do, and
rounding the strength to 255 would write another.

`xbox-output.json` holds the report that sets an Xbox One or Series pad's four motors through the
HID interface Windows gives the pad on a cable or the adapter, each from the engine's 16-bit
magnitudes: the id's byte 0, since that interface's descriptor numbers no reports, the on bits
0x0f, the left and right triggers' and the strong and weak grips' strengths in hundredths, as SDL
divides them, then the longest duration, no delay and SDL's repeats. It is the report the pad's own
Bluetooth descriptor declares as 0x03, which SDL writes there. Only the engine writes it: WebHID
reads a wired pad through that interface in Chrome, but padbench writes nothing to it there; the
hardware check confirms what Windows does with it.

`trigger-effects.json` holds samples of Sony's trigger effects as Nielk1's TriggerEffectGenerator,
at its revision 6, built them when run in .NET: each `effect` and its settings, as
`web/src/lib/model/trigger-effects.ts` names them, and the eleven `bytes` the generator wrote, or
`null` where it refused the settings. Slope feedback's samples include ones whose zones fall on a
half, which the generator rounds to the even neighbour in single-precision floats.

## The Switch Pro Controller

No genuine Switch Pro Controller has been captured, so three files beside the folders check its
decoder, its handshake and what its link writes after meanwhile, built from Linux's hid-nintendo,
SDL's Switch driver, Chromium's `nintendo_controller.cc` and dekuNukem's
Nintendo_Switch_Reverse_Engineering notes, the calibrations and colours in them made up in the
layouts those give. The website's tests (`web/src/lib/input/hid/switchpro.test.ts` and
`switchpro-link.test.ts`) and the engine's (`engine/Engine.Tests/SwitchProTests.cs` and
`SwitchProLinkTests.cs`) read all three in place.

`switch-pro-input.json` holds input reports, each its `bus`, its report `id` and its `data` in
hexadecimal from the first byte after the id, as a capture's are, with what a decoder must read of
it: the buttons `held`, every declared axis's raw value in `axes`, and for the full report its
`motion` row, in the DualSense's axes, and its `battery`, its level and status. A report padded as
Windows pads a Bluetooth one, to 361 bytes, is among them.

`switch-pro-handshake.json` holds `cases`, each a pad played to the handshake as it opens. Its
`pad` gives its `bus`, the `length` of its reports after their id, which its output reports take
too, the USB commands (`usb`) and the `subcommands` it answers and those it `refuses`, its `memory`
by address in hexadecimal, read as 0xFF where none is given, when it sends its `full` report (from
a time in microseconds, once the report mode is set, `mode`, or `never`), the length its replies to
reads say where it says another (`readLength`), the reports another program's handshake has it
send (`others`), each at its time, and the byte it answers a read of its player lights with
(`players`), which setting them sets. A played pad answers a write 8 ms after it, and sends its
full report every 8 ms; each reply starts with nothing held and both sticks at 2048. The handshake
starts at 0, and must make its first write at `firstWriteUs`, write the `writes`, each its id and
bytes in hexadecimal with the zeros after its last byte left out, and read each stick axis's
`sticks` (its minimum, centre and maximum, leftx, lefty, rightx, righty), the `motion`
calibration's scales, in the row's order, the `colours` it stores, and what its `playerLights`
show, each `null` where it takes none.

`switch-pro-output.json` holds HD rumble's `encodings`, an actuator's two bands, each a frequency
in hertz and an amplitude in Linux's units, and the four bytes they take; Vibrate's `motors`, a
level from 0 to 255 and its bytes; and the motor test's `tones`, a frequency and an amplitude in
thousandths of the most, and its bytes, all from Linux's own lookup in hid-nintendo, not from
padbench's code. Its `plays` start where the first case of `switch-pro-handshake.json` ends, its
pad played on: the `asks` of the link, each at a time (Vibrate's motors, a tone on a side, the
player lights, the Home ring, or putting back what was set), what `others` set on the pad, its
player lights, every report the link must write until `until`, each with its time, and what the
pad's `playerLights` then show.

## The Switch 2 Pro Controller

It sends nothing through HID until requests written to its second interface's bulk endpoints set
it up (see The Switch 2 Pro Controller in the plan). Its captures, in `057e-2069-usb/`, check its
decoder as any pad's check theirs, and `switch2-setup.json` checks the setup. The website's tests
(`web/src/lib/input/hid/switch2-setup.test.ts`) and the engine's
(`engine/Engine.Tests/Switch2SetupTests.cs`) read it in place.

Its `requests` are the setup's, as SDL's `SDL_hidapi_switch2.c` writes them, taken from its source,
not from padbench's code: its seven reads of the pad's memory, then its ten commands, each in
hexadecimal, its 8-byte header first. Every setup must write all of them, in order, whatever the pad
answers. Its `lights` are the command that sets the pad's player lights, as SDL writes it, from the
same source: for each `lit`, the lights lit, a bit each from the left, the `request` that sets them,
in hexadecimal. Its `cases` each play a `pad` to the setup: a played pad answers each request 2 ms
after it is written, or after `readReplyUs` for a read where it is slower, unless `answers` is
false: its reply is the request's header with 0x01 in place of 0x91, then for a command four 0s, and
for a read 0x40, three 0s, the address read and 64 bytes of its `memory` from there, given by
address in hexadecimal and read as 0xFF where none is given, in a transfer of 64 bytes and one of
16, the second `secondTransferUs` after the first where a case gives it, and at once otherwise. Its
first report through HID comes 1 ms after the request `reportsAfter` names is written, a read by its
address and a command by its command and subcommand, or never where it is null. A pad `reporting`
already reports as the setup starts, set up before, so the setup is told so at 0 and writes its
reads alone, the requests whose command is 0x02, which still find its sticks' calibration. The setup
starts at 0, and must then say how it went as the case's `outcome` gives it: how many requests the
pad `answered`, of how many `requests`, those it left `unanswered`, by name, whether it `reported`,
and the request written last before its first report, `after`, where it reported. What it read must
give each stick axis's minimum, centre and maximum, leftx, lefty, rightx and righty, as `sticks`
gives them, or none where it is null. The factory calibrations in `memory` are a pad's from
ndeadly's switch2_controller_research, and the user's own are made up in their layout.

`switch2-output.json` holds its rumble, from SDL's `SDL_hidapi_switch2.c`, by a script written
from SDL's source, not from padbench's code: the `encodings`, an actuator's two bands, each a
frequency and an amplitude in SDL's own units, and the five bytes `EncodeHDRumble` packs them in;
Vibrate's `motors`, a level from 0 to 255 and its five bytes, both bands at SDL's frequencies at
the level's share of SDL's most; and the link's `plays`, each the `asks` of the link at their times
(Vibrate's motors, strong then weak, or putting back what was set) and every report it must write
until `until`, each with its time, its id and bytes in hexadecimal, the zeros after its last byte
left out, for a pad whose descriptor declares output report 0x02 at 63 bytes. The website's tests
(`web/src/lib/input/hid/switch2pro-link.test.ts`) and the engine's
(`engine/Engine.Tests/Switch2ProLinkTests.cs`) read it in place.

`steam-output.json` holds the Steam Controller's link, from SDL's `SDL_hidapi_steam_triton.c` and
`steam/controller_structs.h`, by a script written from SDL's source, not from padbench's code: the
`settings`, feature report 0x01 that turns the pad's mouse and keyboard off and its motion on, as
SDL writes them while a program reads its sensors, its id and bytes in hexadecimal, the zeros
after its last byte left out; Vibrate's `motors`, a level from 0 to 255 and
the 16-bit speed SDL takes it as, little-endian in hexadecimal; and the link's `plays`, each the
`asks` of the link at their times (none, as the reader drives the link on opening the pad,
Vibrate's motors, strong then weak, or putting back what was set) and every report it must write
until `until`, each with its time, `feature` or `output`, and its id and bytes as the settings' are,
for a pad whose descriptor declares output report 0x80 at 9 bytes. The website's tests
(`web/src/lib/input/hid/steam-link.test.ts`) and the engine's
(`engine/Engine.Tests/SteamLinkTests.cs`) read it in place.

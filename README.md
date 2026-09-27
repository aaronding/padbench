# padbench

A gamepad tester that measures, not just lights up buttons. Every button, stick drift, gate shape,
diagonal reach and triggers, for Xbox, PlayStation and Switch pads, arcade sticks and leverless
boards. It runs in the browser, where Chrome and Edge can also read a pad report by report, for its
real report rate, and a Windows app will add what no browser can see, such as a keyboard read while a
game has focus.

**Nothing is uploaded.** The page reads your controller locally. After it loads, nothing is sent
unless you ask for it (the feedback form; in the Windows app, an update check you start yourself).
You can check this in your browser's developer tools: no request goes anywhere but padbench.com.

Website: [padbench.com](https://padbench.com)

## Status

Alpha 5 (milestone 4 of [docs/plan.md](docs/plan.md), which records the decisions made before any
code: the stack, the input sources and their contract, the desktop app's engine, and the
milestones). The page draws each connected controller and lights what is pressed, lists its buttons
and triggers and shows which are pressed, and where its sticks and triggers are: as percentages that
read the same from every source, with the raw value each source reports beside them, and labels Sony
and Nintendo pads as their own. On the website it reads them through the browser's Gamepad API. In
Chrome and Edge, an advanced mode also reads a pad you approve through WebHID, report by report: its
true report rate and its raw reports, with the DualSense decoded, and its Mute read over USB
(milestone 4). In the Windows app, the same page is fed by the app's own engine, which reads XInput
controllers natively, and the DualSense report by report through HID (milestone 5, in progress). The
tester itself will be ported from the gamepad test page of sf6-input-check, an earlier fighting-game
tool by the same author (private for now).

## Running it

[docs/setup.md](docs/setup.md) sets up a Windows or Mac machine. Then `just dev` runs the website,
and on Windows, `just app` runs the app. `just` on its own lists every command, and
[docs/structure.md](docs/structure.md) explains what each folder holds.

## How this is being built

padbench is built by Aaron Ding with Claude, in Claude Code, as a pair programmer.

- **Planning.** [docs/plan.md](docs/plan.md) came out of design discussions with Claude. Claude laid
  out options, trade-offs and recommendations; every decision in the plan is mine.
- **Research.** The facts the plan rests on, such as how each browser exposes controllers, what
  Bluetooth does to report rates, and what hosting costs, were researched by parallel Claude
  agents, with separate agents checking each claim against primary sources before it was used.
- **Review.** Independent agents reviewed the plan for gaps, contradictions and stale text before
  any code was written.
- **Code.** Claude writes code under my direction. I review every change, test it on real
  controllers, and decide what ships.

## License

MIT

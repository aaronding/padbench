# padbench

A gamepad tester that measures, not just lights up buttons. Every button, stick drift, gate shape,
diagonal reach and triggers, for Xbox, PlayStation and Switch pads, arcade sticks and leverless
boards. It runs in the browser, where Chrome and Edge can also read a pad report by report, for its
real report rate, and a Windows app will add what no browser can see, such as a keyboard read while a
game has focus. It was inspired by the gamepad test page of sf6-input-check, an earlier
fighting-game tool by the same author (private for now).

**What you press stays on your device.** The page reads your controller locally, and what it
measures is never uploaded. For now, while the beta is tested, one thing is sent unasked: as a
controller connects, padbench.com records what kind it is and how the page read it, with the domain
of the site that linked there and the sender's IP address, browser and system, and deletes each
record after 90 days, but for the kind of a controller it could not name, which it keeps with
nothing of who sent it. It shows which controllers padbench fails to recognise, and whether anyone
uses it. Nothing else is sent unless you ask for it (the feedback form; in the Windows app, an
update check you start yourself). You can check this in your browser's developer tools: no request
goes anywhere but padbench.com. [padbench.com/privacy](https://padbench.com/privacy) says what is
recorded, lists what is kept on your device, and how to erase it.

Website: [padbench.com](https://padbench.com)

## Status

The website is on [padbench.com](https://padbench.com), and each release is listed with its notes
under the repository's Releases. It covers milestones 5 to 7, and most of 8, of
[docs/plan.md](docs/plan.md), which records the decisions made before any code: the stack, the input
sources and their contract, the desktop app's engine, and the milestones. The Windows app keeps up
with it, tested locally and not yet released.

The tester fills one screen: a tab for each controller, its drawing lit as it is pressed, with its
sticks and triggers, labelled as Xbox, PlayStation or Switch pads label them; cards under it that
count each control's presses and any bounce, and trace each stick's gate beside its drift and
reach; and a details panel for what the pad is, its timing and motion, and the pad as its source
reports it. On a phone, a menu at the top takes the panel's place: held upright the tester scrolls
as one page, and held sideways it fits one screen. It recognises controllers by their ids and
names, measures where each stick rests and so its drift, each button's shortest press and what a
board does with opposite directions, vibrates a pad where it can, and turns a 3D pad as a
DualSense is turned. Under Games it has four short games that read the pad
as games do: a fighting game that plays the commands you perform as a fighter's moves on a
training dummy, beside an input history, so a d-pad that drops a diagonal shows it; a shoot 'em up;
a first-person shooter; and a racing game steered by the pad turned like a wheel. Help, at
/help, explains what each measurement means and what works where.

On the website it reads controllers through the browser's Gamepad API, and a keyboard as a
controller, for leverless boards in keyboard mode. In Chrome and Edge, each pad can also be read
through WebHID once you approve it, report by report: its true report rate and its raw reports,
with the DualSense, the DualShock 4 and the Switch Pro Controller decoded, other pads read through
their report descriptors, and a pad read both ways shown once, its two readings compared in the
Raw tab, where any pad can also be recorded to a file, to play back later with Open recording, as
the tests do to run without a controller. In the Windows app, the same page is fed by the app's
own engine, which reads XInput controllers natively, Sony's and Nintendo's pads report by report
through HID, and the keyboard even while a game has focus.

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

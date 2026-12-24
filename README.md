# PadBench

A free, browser-based gamepad tester that measures how your controller actually performs — not just
which buttons light up.

Try it at **[padbench.com](https://padbench.com)**.

## What you can test

Works with Xbox, PlayStation, and Nintendo Switch controllers, as well as arcade sticks and
leverless boards.

- **Buttons & triggers:** live input view, press counts, shortest press time, trigger travel, and
  double-click / bounce detection.
- **Sticks & D-pad:** stick drift at rest, circularity, diagonal reach, and dead zones.
- **Polling rate:** measure how often your controller reports input (with high-precision wired and
  Bluetooth readings in Chrome and Edge).
- **Opposite directions (SOCD):** check how your leverless board or keyboard handles Left+Right and
  Up+Down inputs.
- **Rumble, motion & extras:** vibration motor test, 3D gyroscope/accelerometer preview, player
  lights, and adaptive trigger effects on supported controllers.
- **Playable test games:** four quick mini-games — fighting, shoot 'em up, first-person shooter,
  and racing — designed to reveal dropped diagonals, stick drift, and trigger issues in real play.

## Privacy

Your controller inputs stay on your device. PadBench sets no cookies, loads no third-party
analytics scripts, and never uploads your test measurements. See
[padbench.com/privacy](https://padbench.com/privacy) for full details.

## Running locally

See [docs/setup.md](docs/setup.md) to set up a development environment and
[docs/structure.md](docs/structure.md) for an overview of the repository. Once installed, run
`just dev` for the website or `just` to list all commands.

## License

MIT

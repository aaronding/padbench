import { SOURCE_KINDS, type Capabilities } from '../src/lib/input/contract';

// The checklist of end-to-end tests (docs/plan.md, milestone 8): everything the tester does, a row
// each, taken from the plan's The screen and Pad tools rather than from the tests, so what no test
// covers shows. Each row of what is done with a pad has a cell for each source a pad is read
// through, and for a recording played back, which the screen shows as a pad of the source it was
// recorded through: the tests that cover it there, by title; why it is not on that source, from
// the source's capabilities wherever the contract says it, and in words elsewhere, with any tests
// that show it is not there; or a gap, with what is missing or what fails. What the page does
// whatever reads the pad has a row each, of its tests alone. checklist.test.ts holds it to what it
// names: every test it names must be one Playwright runs, and every capability it gives as a
// reason must be what that source declares.

/** Where a row is checked: each source a pad is read through, then a recording played back. */
export const COLUMNS = [...SOURCE_KINDS, 'recording'] as const;
export type Column = (typeof COLUMNS)[number];

/** An end-to-end test, as Playwright lists it: its file, any describe blocks, then its title,
 * joined by ›, as `just test-e2e --list` prints them. */
export type Test = `${string}.test.ts › ${string}`;

/** One or more tests. */
export type Tests = readonly [Test, ...Test[]];

/** Capabilities a source declares of every pad it reads, as the contract names them, each with
 * the value it declares: for button changes, their kind. */
export type Claim = {
  readonly [K in keyof Capabilities]?: K extends 'buttonChanges'
    ? Capabilities['buttonChanges']['kind']
    : NonNullable<Capabilities[K]>;
};

/** What a row is on one source: the tests that cover it; not on it, with the reason, its
 * capabilities or words, and any tests that show it is not there; or a gap, with what is missing
 * or what fails. */
export type Cell =
  Tests | { readonly not: Claim | string; readonly shownBy?: Tests } | { readonly gap: string };

/** A row of what is done with a pad, on each source. */
export type Sourced = Readonly<Record<Column, Cell>>;

export interface Checklist {
  /** What the tester does with a pad, by the part of the screen it is in. */
  readonly pads: Readonly<Record<string, Readonly<Record<string, Sourced>>>>;
  /** What the page does whatever reads the pad, each by the tests that check it. */
  readonly page: Readonly<Record<string, Tests>>;
}

/** Why a keyboard has no stick, nor anything measured of one. */
const NO_STICKS =
  "The keyboard maps no stick: GP2040-CE's keyboard mode maps the d-pad, the buttons and the triggers.";

export const CHECKLIST: Checklist = {
  pads: {
    'The pad': {
      'Named, by its model or the name it reports': {
        gamepad: [
          'recognition.test.ts › a pad its ids settle is named by its model, with no question',
          'recognition.test.ts › a copied id says what the pad presents as, and asks which pad it is',
          'screen.test.ts › tabs show only with several controllers, each by its place and brand, or its place alone'
        ],
        webhid: [
          'switch2.test.ts › a Switch 2 Pro Controller added through "+" is set up through WebUSB, and read once its reports come',
          "webhid.test.ts › a stick at ids its record maps nothing under is named by its mode's map, which it fits"
        ],
        engine: [
          "controllers.test.ts › a DualSense the engine's HID reader reads is named by its model, and its drawing follows a press, the d-pad and a trigger"
        ],
        keyboard: ['keyboard.test.ts › a keyboard is read as a controller inside its test area'],
        recording: [
          'recordings.test.ts › a pad read through the Gamepad API plays back from its recording as it was read'
        ]
      },
      'Its buttons lit on the drawing as pressed': {
        gamepad: [
          'controllers.test.ts › the controller drawing follows a press, a stick and a trigger'
        ],
        webhid: [
          'webhid.test.ts › a generic pad is read through its descriptor, and named and drawn as its record says',
          'switch2.test.ts › a Switch 2 Pro Controller added through "+" is set up through WebUSB, and read once its reports come'
        ],
        engine: [
          "controllers.test.ts › a DualSense the engine's HID reader reads is named by its model, and its drawing follows a press, the d-pad and a trigger",
          'keyboard.test.ts › in the app, the engine captures the mapped keys while a notice says so'
        ],
        keyboard: ['keyboard.test.ts › a keyboard is read as a controller inside its test area'],
        recording: [
          'recordings.test.ts › a DualSense played back is drawn as it ended: its controls held, its connection, its battery and a finger on its touchpad'
        ]
      },
      'Its sticks moved on the drawing': {
        gamepad: [
          'controllers.test.ts › the controller drawing follows a press, a stick and a trigger',
          "controllers.test.ts › the readouts' numbers change at most ten times a second, while the drawing follows the stick"
        ],
        webhid: [
          'webhid.test.ts › a generic pad is read through its descriptor, and named and drawn as its record says',
          'webhid.test.ts › a generic pad its record does not name is named by SDL_GameControllerDB'
        ],
        engine: [
          'controllers.test.ts › a stick within its drift and wander of centre reads as at rest, in the Sticks card, the drawing and the Raw tab'
        ],
        keyboard: { not: NO_STICKS },
        recording: [
          'recordings.test.ts › a DualSense played back is drawn as it ended: its controls held, its connection, its battery and a finger on its touchpad'
        ]
      },
      'Its triggers filled on the drawing as pulled': {
        gamepad: [
          'controllers.test.ts › the controller drawing follows a press, a stick and a trigger',
          'xbox.test.ts › the xbox-series is drawn as itself, with no Layout, its triggers filling as they are pulled',
          'nintendo.test.ts › a Switch Pro Controller is drawn as itself, with no Layout, and Light and Vibrate in its tools',
          'steam-drawing.test.ts › the Steam Controller is drawn as itself, with no Layout, its triggers filling as they are pulled'
        ],
        webhid: [
          'webhid.test.ts › a DualShock 4 is read by its own decoder, with its touchpad, motion and battery',
          'webhid.test.ts › a generic pad is read through its descriptor, and named and drawn as its record says'
        ],
        engine: [
          "controllers.test.ts › a DualSense the engine's HID reader reads is named by its model, and its drawing follows a press, the d-pad and a trigger"
        ],
        keyboard: [
          "keyboard.test.ts › the keyboard's keys light its tiles and its drawing while held, a trigger's as a button, with no meter"
        ],
        recording: [
          'recordings.test.ts › a DualSense played back is drawn as it ended: its controls held, its connection, its battery and a finger on its touchpad'
        ]
      },
      'Its d-pad lit on the drawing': {
        gamepad: [
          'screen.test.ts › the layout and labels chosen for a pad draw it so, and are kept for it',
          "screen.test.ts › a down direction's press times stand below it, the way it points, on an arcade stick and a leverless board"
        ],
        webhid: [
          'webhid.test.ts › a DualSense read through WebHID lights its d-pad on the drawing, times each press by its control, and counts a bounce'
        ],
        engine: [
          "controllers.test.ts › a DualSense the engine's HID reader reads is named by its model, and its drawing follows a press, the d-pad and a trigger"
        ],
        keyboard: ['keyboard.test.ts › a keyboard is read as a controller inside its test area'],
        recording: [
          'recordings.test.ts › a DualSense played back is drawn as it ended: its controls held, its connection, its battery and a finger on its touchpad'
        ]
      },
      'Its connection': {
        gamepad: [
          "screen.test.ts › a board's connection stands in its top left corner, level with the small buttons along its top"
        ],
        webhid: [
          'webhid.test.ts › a Bluetooth DualSense switches to its full report from its Controller tab, after the warning'
        ],
        engine: [
          "controllers.test.ts › a DualSense read by the engine's HID reader shows its bus, rate and raw reports"
        ],
        keyboard: {
          not: 'However many keyboards are plugged in, the source reads them as one device, with no connection of its own.'
        },
        recording: [
          'recordings.test.ts › a DualSense played back is drawn as it ended: its controls held, its connection, its battery and a finger on its touchpad'
        ]
      },
      'Its battery': {
        gamepad: {
          not: { battery: 'none' },
          shownBy: [
            'controllers.test.ts › a pad read through the Gamepad API has no thinning to turn off'
          ]
        },
        webhid: [
          'webhid.test.ts › a Bluetooth DualSense switches to its full report from its Controller tab, after the warning',
          'webhid.test.ts › a DualShock 4 is read by its own decoder, with its touchpad, motion and battery',
          'steam.test.ts › a Steam Controller added through "+" has its mouse and keyboard turned off, and is read'
        ],
        engine: [
          "controllers.test.ts › a DualSense read by the engine's HID reader shows its bus, rate and raw reports",
          "controllers.test.ts › the Raw tab shows an engine DualSense's touchpad, motion and battery"
        ],
        keyboard: { not: { battery: 'none' } },
        recording: [
          'recordings.test.ts › a DualSense played back is drawn as it ended: its controls held, its connection, its battery and a finger on its touchpad'
        ]
      },
      'Several pads: a tab each, "+N" and All, input choosing which shows': {
        gamepad: [
          'screen.test.ts › input chooses a controller unless the chosen one is in use, and All is chosen by hand',
          'screen.test.ts › "+N" holds the controllers that do not fit, and input chooses one',
          'screen.test.ts › All draws every controller at once, with no details, and a caption goes back to one',
          'controllers.test.ts › two pads of one model are told apart, and each connect is announced'
        ],
        webhid: [
          'webhid.test.ts › two pads of one model are linked by a press through both, and Forget goes back',
          'links.test.ts › choosing the Gamepad API on one of two linked DualSenses leaves the other in WebHID'
        ],
        engine: [
          'controllers.test.ts › two pads the engine reads stand side by side, a tab each, and input chooses which shows'
        ],
        keyboard: [
          'keyboard.test.ts › the keyboard stands beside a pad, a tab each, and is chosen as it comes and by its tab'
        ],
        recording: [
          'recordings.test.ts › a pad played back stands beside one read now, a tab each, its own marked, and input chooses which shows'
        ]
      }
    },

    'The cards': {
      'Buttons: a tile for each control, dashed until pressed, lit while held': {
        gamepad: [
          'controllers.test.ts › a press read through the Gamepad API shows as pressed',
          'controllers.test.ts › a tile in the Buttons card rings its control on the drawing for a moment, from a click or the keys'
        ],
        webhid: [
          'webhid.test.ts › a DualSense read through WebHID shows its presses, its rate and its reports'
        ],
        engine: [
          'controllers.test.ts › the Buttons card has a tile for every control, solid once pressed and ringed where it chattered, and each press is timed by the drawing'
        ],
        keyboard: [
          "keyboard.test.ts › the keyboard's keys light its tiles and its drawing while held, a trigger's as a button, with no meter"
        ],
        recording: [
          'recordings.test.ts › a pad read through the Gamepad API plays back from its recording as it was read'
        ]
      },
      'Press times, by each control on the drawing': {
        gamepad: [
          "screen.test.ts › a down direction's press times stand below it, the way it points, on an arcade stick and a leverless board",
          "gamepad.test.ts › in Safari › Safari's pad is named without its profile, and timed by its timestamps"
        ],
        webhid: [
          'webhid.test.ts › a DualSense read through WebHID lights its d-pad on the drawing, times each press by its control, and counts a bounce'
        ],
        engine: [
          'controllers.test.ts › the Buttons card has a tile for every control, solid once pressed and ringed where it chattered, and each press is timed by the drawing'
        ],
        keyboard: [
          'keyboard.test.ts › a key for a trigger is timed like a button, and one never seen let go of is not'
        ],
        recording: [
          'recordings.test.ts › a DualSense played back is measured in its cards as it was read: press times, a bounce, its sticks, its triggers, its rate and its tilt'
        ]
      },
      'Chatter, where the source counts it': {
        gamepad: {
          not: 'The Gamepad API is read no more often than every 4 ms, so a bounce falls between its readings.',
          shownBy: [
            'controllers.test.ts › through the Gamepad API, chatter is not counted, and the Buttons card says nothing of it'
          ]
        },
        webhid: [
          'webhid.test.ts › a DualSense read through WebHID lights its d-pad on the drawing, times each press by its control, and counts a bounce'
        ],
        engine: [
          'controllers.test.ts › the Buttons card has a tile for every control, solid once pressed and ringed where it chattered, and each press is timed by the drawing'
        ],
        keyboard: [
          'keyboard.test.ts › a key let go and pressed again within 10 ms is a bounce, ringed in its tile and listed in the Raw tab'
        ],
        recording: [
          'recordings.test.ts › a DualSense played back is measured in its cards as it was read: press times, a bounce, its sticks, its triggers, its rate and its tilt'
        ]
      },
      'Sticks: Drift, and a stick within it at rest': {
        gamepad: [
          'controllers.test.ts › the Sticks card traces a stick read through the Gamepad API round its edge, and measures its drift once let go'
        ],
        webhid: [
          "switch2.test.ts › a Switch 2 Pro Controller's sticks are measured against the calibration its setup reads"
        ],
        engine: [
          "controllers.test.ts › a stick's drift is measured once it is let go, as a number of its own",
          'controllers.test.ts › a drift past 10% reads High in the Sticks card, once two releases agree on it',
          'controllers.test.ts › a stick within its drift and wander of centre reads as at rest, in the Sticks card, the drawing and the Raw tab'
        ],
        keyboard: { not: NO_STICKS },
        recording: [
          'recordings.test.ts › a DualSense played back is measured in its cards as it was read: press times, a bounce, its sticks, its triggers, its rate and its tilt'
        ]
      },
      'Sticks: Edge, and the gate traced': {
        gamepad: [
          'controllers.test.ts › the Sticks card traces a stick read through the Gamepad API round its edge, and measures its drift once let go'
        ],
        webhid: [
          'webhid.test.ts › the Sticks card traces a stick read through WebHID round its edge, the stage meters a trigger, and Reset forgets both'
        ],
        engine: [
          'controllers.test.ts › the Sticks card traces a stick round its edge, and the stage meters a trigger beside it'
        ],
        keyboard: { not: NO_STICKS },
        recording: [
          'recordings.test.ts › a DualSense played back is measured in its cards as it was read: press times, a bounce, its sticks, its triggers, its rate and its tilt'
        ]
      },
      'Sticks: Avg error': {
        gamepad: [
          'controllers.test.ts › the Sticks card traces a stick read through the Gamepad API round its edge, and measures its drift once let go'
        ],
        webhid: [
          'webhid.test.ts › the Sticks card traces a stick read through WebHID round its edge, the stage meters a trigger, and Reset forgets both'
        ],
        engine: [
          'controllers.test.ts › the Sticks card traces a stick round its edge, and the stage meters a trigger beside it'
        ],
        keyboard: { not: NO_STICKS },
        recording: [
          'recordings.test.ts › a DualSense played back is measured in its cards as it was read: press times, a bounce, its sticks, its triggers, its rate and its tilt'
        ]
      },
      'Sticks: estimates, where the calibration went unread': {
        gamepad: [
          "gamepad.test.ts › in Firefox on the Mac › its sticks' figures, read through the range its record assumes, are estimates"
        ],
        webhid: [
          'switch2.test.ts › a Switch 2 Pro Controller set up before it was opened, and not approved through WebUSB, reads as estimates until WebUSB is allowed'
        ],
        engine: [
          'controllers.test.ts › a stick declared with a range the engine assumed reads as an estimate, its drift never High'
        ],
        keyboard: { not: NO_STICKS },
        recording: [
          "recordings.test.ts › a pad recorded with its sticks' range assumed plays back with their figures as estimates"
        ]
      },
      'Sticks: Reset': {
        gamepad: [
          'controllers.test.ts › the Raw tab says the lowest and highest each axis reached, as the trigger meters do'
        ],
        webhid: [
          'webhid.test.ts › the Sticks card traces a stick read through WebHID round its edge, the stage meters a trigger, and Reset forgets both'
        ],
        engine: [
          "controllers.test.ts › a stick's drift is measured once it is let go, as a number of its own"
        ],
        keyboard: { not: NO_STICKS },
        recording: [
          'recordings.test.ts › a DualSense played back is measured in its cards as it was read: press times, a bounce, its sticks, its triggers, its rate and its tilt'
        ]
      },
      'The trigger meters': {
        gamepad: [
          'playstation.test.ts › a DualSense is drawn as itself, with no Layout, and Light and Triggers in its tools',
          'controllers.test.ts › the Raw tab says the lowest and highest each axis reached, as the trigger meters do'
        ],
        webhid: [
          'webhid.test.ts › the Sticks card traces a stick read through WebHID round its edge, the stage meters a trigger, and Reset forgets both'
        ],
        engine: [
          'controllers.test.ts › the Sticks card traces a stick round its edge, and the stage meters a trigger beside it'
        ],
        keyboard: {
          not: "The keyboard's triggers only click: a key pulls one from end to end, so it lights as a button and is timed as one.",
          shownBy: [
            "keyboard.test.ts › the keyboard's keys light its tiles and its drawing while held, a trigger's as a button, with no meter"
          ]
        },
        recording: [
          'recordings.test.ts › a DualSense played back is measured in its cards as it was read: press times, a bounce, its sticks, its triggers, its rate and its tilt'
        ]
      },
      'Polling rate': {
        gamepad: {
          not: { reportRate: 'none' },
          shownBy: [
            'webhid.test.ts › Polling rate and Motion show where WebHID reads the pad, and the drawing makes room for them'
          ]
        },
        webhid: [
          'webhid.test.ts › Polling rate and Motion show where WebHID reads the pad, and the drawing makes room for them',
          'webhid.test.ts › a pad read through WebHID shows the time between its reports in the Polling rate card'
        ],
        engine: [
          "controllers.test.ts › the Polling rate card asks the engine for a pad's full stream, and shows the time between reports",
          'controllers.test.ts › an XInput pad read through the engine shows its rate as state changes'
        ],
        keyboard: { not: { reportRate: 'none' } },
        recording: [
          'recordings.test.ts › a DualSense played back is measured in its cards as it was read: press times, a bounce, its sticks, its triggers, its rate and its tilt'
        ]
      },
      Motion: {
        gamepad: {
          not: { motion: 'none' },
          shownBy: [
            'controllers.test.ts › the Motion card turns its pad with a DualSense read by the engine, and shows only where the sensors are read'
          ]
        },
        webhid: [
          'webhid.test.ts › the Motion card turns its pad with a DualSense read through WebHID',
          "steam.test.ts › a Steam Controller's motion, which its link turns on, reads 1 g up while it lies flat"
        ],
        engine: [
          'controllers.test.ts › the Motion card turns its pad with a DualSense read by the engine, and shows only where the sensors are read'
        ],
        keyboard: { not: { motion: 'none' } },
        recording: [
          'recordings.test.ts › a DualSense played back is measured in its cards as it was read: press times, a bounce, its sticks, its triggers, its rate and its tilt'
        ]
      },
      'The touchpad': {
        gamepad: {
          not: { touch: 'none' },
          shownBy: [
            'controllers.test.ts › a pad read through the Gamepad API has no thinning to turn off'
          ]
        },
        webhid: [
          'webhid.test.ts › a DualShock 4 is read by its own decoder, with its touchpad, motion and battery',
          "steam.test.ts › a Steam Controller's trackpads each show their finger in its Raw tab",
          "steam.test.ts › a finger on each of a Steam Controller's trackpads shows on that trackpad in its drawing"
        ],
        engine: [
          'controllers.test.ts › a finger on a DualSense read by the engine moves on the drawn touchpad, trailing',
          "controllers.test.ts › the Raw tab shows an engine DualSense's touchpad, motion and battery"
        ],
        keyboard: { not: { touch: 'none' } },
        recording: [
          'recordings.test.ts › a DualSense played back is drawn as it ended: its controls held, its connection, its battery and a finger on its touchpad',
          'recordings.test.ts › a DualSense played back says in its Raw tab what its source reported and measures, and each control and axis as it ended'
        ]
      },
      'Touch sensors': {
        gamepad: { not: { capsense: 'none' } },
        webhid: [
          "steam.test.ts › a Steam Controller's touch sensors light its sticks' tops and its grips as they are touched, and its Raw tab names them"
        ],
        engine: [
          "controllers.test.ts › an engine Steam Controller's touch sensors light its drawing and are named in its Raw tab"
        ],
        keyboard: { not: { capsense: 'none' } },
        recording: [
          "steam.test.ts › a Steam Controller's touch sensors play back from its recording as they were touched"
        ]
      }
    },

    'The Controller tab': {
      'What it is, and the source reading it': {
        gamepad: [
          'recognition.test.ts › a pad its ids settle is named by its model, with no question',
          'screen.test.ts › Vibrate is offered where it can run, and the Controller tab lists what padbench reaches'
        ],
        webhid: [
          'webhid.test.ts › a DualSense read through WebHID shows its presses, its rate and its reports',
          'webhid.test.ts › a Switch Pro Controller is shaken hands with, then read with its motion and battery'
        ],
        engine: [
          'controllers.test.ts › an XInput pad read through the engine shows its rate as state changes',
          'controllers.test.ts › the Controller tab says a stick the engine read the calibration of is measured against it'
        ],
        keyboard: [
          "keyboard.test.ts › the keyboard's Controller tab says what it is and copies its details, and its Raw tab reads its keys live"
        ],
        recording: [
          'recordings.test.ts › a pad read through the Gamepad API plays back from its recording as it was read',
          'recordings.test.ts › a DualSense the app reads plays back on the website as the app showed it'
        ]
      },
      'The source switch: Gamepad API or WebHID, Use WebHID and Forget': {
        gamepad: [
          'webhid.test.ts › WebHID on a pad opens the picker for its model, then switches, and is remembered',
          'webhid.test.ts › where the browser has no WebHID, WebHID on a pad says what it measures and where it runs',
          'playstation.test.ts › on a phone or tablet, the pad tools offer no source to choose, and keep the rest'
        ],
        webhid: [
          'webhid.test.ts › a DualSense read through WebHID shows its presses, its rate and its reports',
          'webhid.test.ts › "+" adds a controller the Gamepad API does not list, saying so in words',
          'webhid.test.ts › a pad whose WebHID reading drops keeps its cards and their effects through a pause, and closes them when unplugged'
        ],
        engine: {
          not: "The app's engine reads every pad itself, HID among them, so there is no WebHID to choose, and no Forget.",
          shownBy: [
            'controllers.test.ts › an XInput pad read through the engine shows its rate as state changes'
          ]
        },
        keyboard: {
          not: 'The keyboard is read by its own source alone, with no second reading of it to choose.'
        },
        recording: {
          not: 'A recording plays back through the source it was recorded through, with none to choose.',
          shownBy: [
            'recordings.test.ts › a pad read through the Gamepad API plays back from its recording as it was read'
          ]
        }
      },
      'Which pad is this?': {
        gamepad: [
          'recognition.test.ts › a copied id says what the pad presents as, and asks which pad it is',
          'recognition.test.ts › "None of these" asks no more, until asked again',
          'recognition.test.ts › a pad that reports no name and no ids is found by a search',
          'playstation.test.ts › a pad presenting as a DualShock 4 is drawn as one, until it is answered as another pad'
        ],
        webhid: [
          'webhid.test.ts › an XInput pad is read through the device Windows makes for it, linked, and known by it',
          "webhid.test.ts › an XInput pad on Windows' Xbox 360 driver is offered by the picker, linked, and named with no guess or check",
          "webhid.test.ts › a pad a Mac presents with the Xbox 360 controller's own report is read a byte along, and named with no guess or check"
        ],
        engine: [
          'controllers.test.ts › an XInput pad the engine reads is asked which pad it is, drawn in the layout chosen, kept for it, and copies its details'
        ],
        keyboard: { not: 'The keyboard is no pad a model could name.' },
        recording: [
          "recordings.test.ts › a pad at an XInput pad's ids played back is asked which pad it is, drawn in the layout chosen, and copies its details"
        ]
      },
      'Layout and the label sets': {
        gamepad: [
          'screen.test.ts › the layout and labels chosen for a pad draw it so, and are kept for it',
          'screen.test.ts › What it is says how the pad is drawn, and its Change opens the choices Layout does',
          'screen.test.ts › an XInput pad nobody chose a layout for is asked which it is, until one is chosen',
          'screen.test.ts › the label sets stand on the drawing, centred on its top edge, on a pad as on a board, not in Layout',
          "screen.test.ts › Layout lists Leverless once, and a leverless board's drawing draws its directions as round buttons or keyboard keys"
        ],
        webhid: [
          'webhid.test.ts › the trigger test’s parts are named by the pad’s labels',
          "webhid.test.ts › a stick at ids its record maps nothing under is named by its mode's map, which it fits"
        ],
        engine: [
          'controllers.test.ts › an XInput pad the engine reads is asked which pad it is, drawn in the layout chosen, kept for it, and copies its details'
        ],
        keyboard: [
          'keyboard.test.ts › the keyboard is drawn as a pad until a layout is chosen for it, which it keeps'
        ],
        recording: [
          "recordings.test.ts › a pad at an XInput pad's ids played back is asked which pad it is, drawn in the layout chosen, and copies its details"
        ]
      },
      'Copy details': {
        gamepad: [
          'sending.test.ts › the Controller tab copies a pad’s details, naming the controls not seen yet'
        ],
        webhid: [
          'switch2.test.ts › a Switch 2 Pro Controller added through "+" is set up through WebUSB, and read once its reports come'
        ],
        engine: [
          'controllers.test.ts › an XInput pad the engine reads is asked which pad it is, drawn in the layout chosen, kept for it, and copies its details'
        ],
        keyboard: [
          "keyboard.test.ts › the keyboard's Controller tab says what it is and copies its details, and its Raw tab reads its keys live"
        ],
        recording: [
          "recordings.test.ts › a pad at an XInput pad's ids played back is asked which pad it is, drawn in the layout chosen, and copies its details"
        ]
      },
      'Check every control': {
        gamepad: [
          'sending.test.ts › Check every control guides the pad through each control in a dialog, and records it with its details',
          'sending.test.ts › a pad the browser gives no standard layout is mapped by the check, which names it here and puts the map in its recording',
          'sending.test.ts › Back in the check undoes its latest step, and asks for it again'
        ],
        webhid: [
          'webhid.test.ts › a generic pad nothing names is guessed at, its buttons from four presses, until a check maps it'
        ],
        engine: [
          'controllers.test.ts › Check every control walks a pad the engine reads through each control, and records it'
        ],
        keyboard: [
          "keyboard.test.ts › Check every control walks the keyboard through each of its keys, read in the guide's test area"
        ],
        recording: {
          not: 'A pad played back has nothing new to record.',
          shownBy: [
            'sending.test.ts › Check every control guides the pad through each control in a dialog, and records it with its details'
          ]
        }
      },
      'Keyboard mode: its key mapping, its test area, and in the app its capture': {
        gamepad: { not: 'Only the keyboard is read by its keys.' },
        webhid: { not: 'Only the keyboard is read by its keys.' },
        engine: [
          'keyboard.test.ts › in the app, the engine captures the mapped keys while a notice says so'
        ],
        keyboard: [
          'keyboard.test.ts › a keyboard is read as a controller inside its test area',
          "keyboard.test.ts › Check every control walks the keyboard through each of its keys, read in the guide's test area",
          "keyboard.test.ts › the keyboard's Controller tab says what it is and copies its details, and its Raw tab reads its keys live"
        ],
        recording: {
          not: 'Nothing is read from a recording, so a keyboard played back has no test area or mapping.',
          shownBy: [
            'recordings.test.ts › a keyboard read in its test area plays back by its controls'
          ]
        }
      }
    },

    'The Raw tab': {
      'What the source reported and measures, and each control and axis live': {
        gamepad: [
          'controllers.test.ts › a stick moved through the Gamepad API shows how far, with its raw values, and up is up',
          'controllers.test.ts › the Raw tab says the lowest and highest each axis reached, as the trigger meters do',
          "webhid.test.ts › the Raw tab says what the source measures, and how a pad's two readings compare"
        ],
        webhid: [
          'webhid.test.ts › a generic pad is read through its descriptor, and named and drawn as its record says',
          "webhid.test.ts › the Raw tab says what the source measures, and how a pad's two readings compare"
        ],
        engine: [
          'controllers.test.ts › an axis row from the engine shows how far, with its raw integers, and up is up',
          "controllers.test.ts › the Raw tab counts an engine pad's samples and turns its thinning off"
        ],
        keyboard: [
          "keyboard.test.ts › the keyboard's Controller tab says what it is and copies its details, and its Raw tab reads its keys live"
        ],
        recording: [
          'recordings.test.ts › a DualSense played back says in its Raw tab what its source reported and measures, and each control and axis as it ended'
        ]
      },
      'Raw reports': {
        gamepad: { not: 'The Gamepad API passes on what it reads of a pad, never its reports.' },
        webhid: [
          'webhid.test.ts › a DualSense read through WebHID shows its presses, its rate and its reports',
          'webhid.test.ts › a controller with nothing padbench can read shows its rate and raw reports only'
        ],
        engine: [
          "controllers.test.ts › a DualSense read by the engine's HID reader shows its bus, rate and raw reports"
        ],
        keyboard: { not: 'A keyboard sends keys, not reports.' },
        recording: [
          'recordings.test.ts › a DualSense read through WebHID plays back with its reports and its rate'
        ]
      },
      'The guided capture': {
        gamepad: {
          not: "The guided capture records a pad's reports, which the Gamepad API never passes on."
        },
        webhid: [
          'webhid.test.ts › the guided capture records what each step asks, and saves it as a file',
          'webhid.test.ts › a generic pad nothing names keeps its buttons numbered, until its guided capture names them'
        ],
        engine: [
          "controllers.test.ts › the guided capture records a DualSense the engine's HID reader passes on the reports of"
        ],
        keyboard: { not: 'A keyboard sends keys, not reports, for a capture to record.' },
        recording: {
          not: "Nobody holds a pad played back to follow the capture's steps.",
          shownBy: [
            'recordings.test.ts › a DualSense read through WebHID plays back with its reports and its rate'
          ]
        }
      },
      "Comparing a pad's two readings": {
        gamepad: [
          "webhid.test.ts › the Raw tab says what the source measures, and how a pad's two readings compare"
        ],
        webhid: [
          "webhid.test.ts › the Raw tab says what the source measures, and how a pad's two readings compare",
          'webhid.test.ts › a Bluetooth DualSense switches to its full report from its Controller tab, after the warning'
        ],
        engine: {
          not: "The app reads each pad once, through the engine: its comparison with the web view's Gamepad API comes with milestone 12."
        },
        keyboard: { not: 'The keyboard is read once, by its own source.' },
        recording: { not: 'A recording is never linked to a pad read now.' }
      }
    },

    'The pad tools': {
      "Vibrate's vibration test": {
        gamepad: [
          'screen.test.ts › Vibrate is offered where it can run, and the Controller tab lists what padbench reaches'
        ],
        webhid: [
          "steam.test.ts › Vibrate plays a Steam Controller's motors through report 0x80, each alone, then both"
        ],
        engine: [
          'controllers.test.ts › Vibrate rumbles a pad the engine can, and warns before switching a Bluetooth Sony pad'
        ],
        keyboard: { not: { rumble: 'none' } },
        recording: {
          not: { rumble: 'none' },
          shownBy: [
            'recordings.test.ts › a pad read through the Gamepad API plays back from its recording as it was read'
          ]
        }
      },
      'The motor test': {
        gamepad: [
          'screen.test.ts › on the PlayStation stage, the motor test plays through the browser where it rumbles the pad',
          'screen.test.ts › Play plays a motor for four seconds, counted again from each move of its strength',
          "screen.test.ts › Xbox's stage plays each grip's motor and each trigger's through the browser's trigger-rumble",
          "nintendo.test.ts › where the browser rumbles it, Nintendo's motor test plays each actuator's strength through it"
        ],
        webhid: [
          'webhid.test.ts › on the PlayStation stage, Vibrate opens the motor test, choosing WebHID on a DualSense the browser cannot rumble',
          "webhid.test.ts › the motor test's Sweep climbs a motor's strength, its button showing how far",
          "webhid.test.ts › Nintendo's motor test plays a tone on one actuator, the other resting, and stops it"
        ],
        engine: [
          "controllers.test.ts › the motor test plays a DualSense's frequencies through the engine over USB, up to 1000 Hz",
          "controllers.test.ts › Xbox's stage plays each grip's motor and each trigger's through the engine, once it finds them"
        ],
        keyboard: { not: { rumble: 'none', tones: 'none', triggerRumble: 'none' } },
        recording: { not: { rumble: 'none', tones: 'none', triggerRumble: 'none' } }
      },
      'The trigger test': {
        gamepad: {
          not: { triggers: 'none' },
          shownBy: [
            'webhid.test.ts › Light and Triggers on a pad the Gamepad API reads choose WebHID on it, then open their panels'
          ]
        },
        webhid: [
          'webhid.test.ts › Triggers set a DualSense’s effects through WebHID, drawn over the zones, and set them off as it closes'
        ],
        engine: [
          'controllers.test.ts › Light and Triggers set a DualSense the engine reads through the engine, and put back what they can'
        ],
        keyboard: { not: { triggers: 'none' } },
        recording: {
          not: { triggers: 'none' },
          shownBy: [
            'recordings.test.ts › a DualSense read through WebHID plays back with its reports and its rate'
          ]
        }
      },
      'The light test': {
        gamepad: {
          not: { light: 'none', players: 'none', home: 'none' },
          shownBy: [
            'webhid.test.ts › Light and Triggers on a pad the Gamepad API reads choose WebHID on it, then open their panels'
          ]
        },
        webhid: [
          'webhid.test.ts › Light sets a DualSense’s light bar and player lights through WebHID, and keeps them as it closes',
          "webhid.test.ts › Nintendo's stage sets a Switch Pro Controller's player lights and Home ring, shows what it says, and puts back what it reported"
        ],
        engine: [
          'controllers.test.ts › Light and Triggers set a DualSense the engine reads through the engine, and put back what they can'
        ],
        keyboard: { not: { light: 'none', players: 'none', home: 'none' } },
        recording: {
          not: { light: 'none', players: 'none', home: 'none' },
          shownBy: [
            'recordings.test.ts › a DualSense read through WebHID plays back with its reports and its rate'
          ]
        }
      },
      'The SOCD check, and the Opposite directions card': {
        gamepad: [
          'controllers.test.ts › the SOCD check reads a pad through the Gamepad API whose d-pad reports both of a pair'
        ],
        webhid: [
          'webhid.test.ts › the SOCD check reads a DualSense through WebHID, whose d-pad is a hat, which reports neither of a pair'
        ],
        engine: [
          'controllers.test.ts › the SOCD check reads a board that cleans a pair to neither, and play that reports both'
        ],
        keyboard: [
          'keyboard.test.ts › the keyboard plays the SOCD check from its card, its one test area moved into the dialog'
        ],
        recording: [
          'recordings.test.ts › a keyboard played back plays the SOCD check from its Opposite directions card, reporting both of each pair'
        ]
      },
      'Fighting game': {
        gamepad: [
          'fighting.test.ts › the fighting-game test marks each command performed, beside the input history @games',
          'fighting.test.ts › in the fighting-game test, a command performed comes out as its move, and strikes the dummy @games'
        ],
        webhid: [
          'webhid.test.ts › the fighting-game test reads a DualSense through WebHID, and marks a command its hat and □ perform @games'
        ],
        engine: [
          'controllers.test.ts › the fighting-game test reads a pad the engine reads, and marks a command performed @games'
        ],
        keyboard: [
          'keyboard.test.ts › the fighting-game test watching the keyboard holds its test area, where a command played with keys is performed @games'
        ],
        recording: [
          'recordings.test.ts › the fighting-game test reads a pad played back, and marks the command it plays performed @games'
        ]
      },
      "Shoot 'em up": {
        gamepad: [
          "controllers.test.ts › the shoot 'em up test flies the plane with the d-pad or either stick, whichever moved last @games"
        ],
        webhid: [
          "webhid.test.ts › the shoot 'em up test reads a DualSense through WebHID, whose hat flies the plane @games"
        ],
        engine: [
          "controllers.test.ts › the shoot 'em up test reads a pad the engine reads, whose d-pad flies the plane @games"
        ],
        keyboard: [
          "keyboard.test.ts › the shoot 'em up test watching the keyboard holds its test area, where the arrows fly the plane @games"
        ],
        recording: [
          "recordings.test.ts › the shoot 'em up test reads a pad played back, whose d-pad flies the plane @games"
        ]
      },
      'First-person shooter': {
        gamepad: [
          'shooter.test.ts › the first-person shooter test draws its arena, turns with the right stick, and reads the pad @games'
        ],
        webhid: [
          'webhid.test.ts › the first-person shooter test reads a DualSense through WebHID, whose right stick turns the view, and offers gyro aim @games'
        ],
        engine: [
          'controllers.test.ts › the first-person shooter test reads a pad the engine reads, whose right stick turns the view @games'
        ],
        keyboard: {
          not: 'The first-person shooter needs both sticks, which the keyboard has neither of.'
        },
        recording: [
          'recordings.test.ts › the first-person shooter test reads a pad played back, whose right stick turns the view @games'
        ]
      },
      Racing: {
        gamepad: [
          'racing.test.ts › through the Gamepad API the racing test steers by the left stick, and says why @games'
        ],
        webhid: [
          'racing.test.ts › through the Gamepad API, Use WebHID moves the racing test to WebHID, where the pad steers by its turn @games'
        ],
        engine: [
          'racing.test.ts › the racing test draws its circuit, steers by the pad turned like a wheel, and puts the triggers back @games'
        ],
        keyboard: {
          not: 'The racing test steers by a left stick, or by a pad turned like a wheel, which the keyboard has neither of.'
        },
        recording: [
          'recordings.test.ts › the racing test reads a pad played back through the Gamepad API, whose left stick steers @games'
        ]
      }
    },

    Recordings: {
      'Record, then Open recording plays it back': {
        gamepad: [
          'recordings.test.ts › a pad read through the Gamepad API plays back from its recording as it was read',
          'sending.test.ts › a recording saved from Record carries the pad’s details, which its playback shows'
        ],
        webhid: [
          'recordings.test.ts › a DualSense read through WebHID plays back with its reports and its rate'
        ],
        engine: [
          'recordings.test.ts › a DualSense the app reads plays back on the website as the app showed it'
        ],
        keyboard: [
          'recordings.test.ts › a keyboard read in its test area plays back by its controls'
        ],
        recording: {
          not: 'A pad played back is never recorded again.',
          shownBy: [
            'recordings.test.ts › a pad read through the Gamepad API plays back from its recording as it was read'
          ]
        }
      }
    },

    'The notices': {
      'A hidden tab, or a window not in front': {
        gamepad: [
          'controllers.test.ts › a notice says how long the browser passed on nothing while the tab was hidden',
          'gamepad.test.ts › in Safari › a notice says how long Safari passed on nothing while its window was not in front'
        ],
        webhid: { not: "WebHID keeps passing on a pad's reports while its page is hidden." },
        engine: {
          not: 'The engine reads every pad whichever window is in front, a hidden page among them.'
        },
        keyboard: {
          not: 'The keyboard is read only in its focused test area, and a page hidden or left lets go of every key it held.'
        },
        recording: {
          not: 'A recording open keeps its own notice first on the stage, until Close recording takes its pads away, so the notice of a gap it carries from a hidden page waits behind it, counted in its "+1 more".',
          shownBy: [
            "recordings.test.ts › a recording's notice stays first while it is open, a hidden page's or a guessed layout's waiting behind it"
          ]
        }
      },
      'A pad named but not read': {
        gamepad: [
          'gamepad.test.ts › in Chrome on Windows › a DualShock 3, which sends nothing, has a notice say it is not supported, and why'
        ],
        webhid: {
          not: 'The notice is decided from what the pad is recognised as, whichever source lists it, and no WebHID decoder asks a DualShock 3 for its reports either.',
          shownBy: [
            'gamepad.test.ts › in Chrome on Windows › a DualShock 3, which sends nothing, has a notice say it is not supported, and why'
          ]
        },
        engine: {
          not: 'The app names the old pads from the USB devices its engine lists, which is still to come (milestone 12).'
        },
        keyboard: { not: 'The keyboard is read by its keys.' },
        recording: {
          not: 'A pad played back is shown as it was read, and a pad that sent nothing leaves nothing to play.'
        }
      },
      'Buttons only numbered': {
        gamepad: [
          'gamepad.test.ts › in Chrome on Windows › a pad nothing names keeps its buttons numbered, and its notice offers the presses that guess them',
          'gamepad.test.ts › in Safari › a pad Safari gives no standard layout keeps its numbers, and a notice says where it is named'
        ],
        webhid: [
          'webhid.test.ts › a generic pad nothing names keeps its buttons numbered, until its guided capture names them'
        ],
        engine: [
          'controllers.test.ts › a generic pad the engine reads keeps its buttons numbered, until four presses guess them, which a notice says'
        ],
        keyboard: { not: "The keyboard's controls are named by its key mapping." },
        recording: {
          not: 'A pad played back is named as it was where it was recorded, and nothing can be pressed for it.'
        }
      },
      'Buttons a guess names': {
        gamepad: [
          'gamepad.test.ts › in Firefox on the Mac › a pad nothing names is guessed at: its sticks by the order of its axes, its buttons from four presses'
        ],
        webhid: [
          'webhid.test.ts › a generic pad nothing names is guessed at, its buttons from four presses, until a check maps it'
        ],
        engine: [
          'controllers.test.ts › a generic pad the engine reads keeps its buttons numbered, until four presses guess them, which a notice says'
        ],
        keyboard: { not: "The keyboard's controls are named by its key mapping." },
        recording: {
          not: 'A recording carries no guess: a guessed pad plays back numbered, unless its recording carries a map.'
        }
      },
      'The Bluetooth Sony warning': {
        gamepad: [
          'gamepad.test.ts › in Chrome on Windows › the motor test warns once that a DualShock 4 on Bluetooth would be switched'
        ],
        webhid: [
          'webhid.test.ts › a Bluetooth DualSense in its reduced mode gets the warning before Light writes to it',
          'webhid.test.ts › a Bluetooth DualSense switches to its full report from its Controller tab, after the warning'
        ],
        engine: [
          'controllers.test.ts › Vibrate rumbles a pad the engine can, and warns before switching a Bluetooth Sony pad'
        ],
        keyboard: { not: { rumble: 'none', light: 'none', triggers: 'none' } },
        recording: { not: { rumble: 'none', light: 'none', triggers: 'none' } }
      },
      'A pad drawn by a guess': {
        gamepad: [
          'screen.test.ts › a pad drawn by a guess says so, and "Not now" hides it from then on',
          'screen.test.ts › a pad padbench can place, or one the player chose a drawing for, has no such notice',
          'screen.test.ts › a pad is drawn as a guess, and says so, when the models cannot be read'
        ],
        webhid: [
          'webhid.test.ts › a pad WebHID reads that nothing places is drawn by a guess, which a notice says once its numbered buttons are set aside'
        ],
        engine: [
          'controllers.test.ts › a pad the engine reads that nothing places is drawn by a guess, which a notice says'
        ],
        keyboard: [
          'keyboard.test.ts › the keyboard is drawn as a pad until a layout is chosen for it, which it keeps'
        ],
        recording: {
          not: 'A recording open keeps its own notice first on the stage, until Close recording takes its pads away, so the notice of a pad drawn by a guess waits behind it, counted in its "+1 more"; Layout draws the pad as chosen.',
          shownBy: [
            "recordings.test.ts › a recording's notice stays first while it is open, a hidden page's or a guessed layout's waiting behind it"
          ]
        }
      },
      'A device that is no controller': {
        gamepad: [
          'gamepad.test.ts › in Chrome on Windows › a headset Chrome lists as a gamepad gets no tab, and a notice says it does not appear to be a controller',
          'gamepad.test.ts › in Chrome on Windows › a headset beside a controller has no notice, which shows only while no controller does'
        ],
        webhid: {
          not: 'WebHID lists only the devices padbench reads as controllers, in its picker and among those approved.'
        },
        engine: {
          not: 'The notice is of what the Gamepad API lists, which the app reads no pad through: its engine reads them itself.'
        },
        keyboard: { not: 'The keyboard source reads the keyboard alone.' },
        recording: {
          not: 'A recording holds only what a source declared, and the Gamepad API source declares no such device.'
        }
      }
    }
  },

  page: {
    'The landing': [
      'screen.test.ts › with no controller, the website says what padbench is, over an empty pad playing a demo',
      "screen.test.ts › in a short window or a narrow one, the landing's cards never cover what to do",
      'home.test.ts › the home page says what padbench is, and asks for a controller',
      "mode.test.ts › the landing's demo takes on a mode chosen while it plays",
      'tool-pages.test.ts › stick drift tool page shows standby plots, measures live sticks, and keeps the pad when moving to the full tester',
      'tool-pages.test.ts › polling rate tool page shows standby histogram and prompts to switch a Gamepad API pad to WebHID'
    ],
    'The screen at each width': [
      'screen.test.ts › the screen fills the window with no page scroll, at desktop width',
      'screen.test.ts › the screen fills the window with no page scroll, at tablet width',
      'screen.test.ts › the stick circles are in the Sticks card, under the drawing, never one at each side',
      'controllers.test.ts › where the stage is too short for the cards at its foot, they stand together beside the drawing, in its middle',
      'controllers.test.ts › where the stage is tall enough, the cards stand at its foot, in one row where they fit, or else two to a row',
      'controllers.test.ts › on a very wide stage, the cards stand in one row under the drawing, all within 100rem',
      'webhid.test.ts › at 1280x720, 100% › the trigger test and the light card never cover each other or the rest of the stage',
      'webhid.test.ts › the stage fits a DualSense through WebHID at every window size, the details panel docked',
      'webhid.test.ts › the stage fits a DualSense through WebHID at every window size, the details panel hidden',
      'webhid.test.ts › the stage fits a DualSense through WebHID at every window size, the details panel widened',
      'webhid.test.ts › the stage fits a DualSense through WebHID with its trigger test open at every window size, the details panel docked',
      'webhid.test.ts › the stage fits a DualSense through WebHID with its motor test open at every window size, the details panel docked',
      'webhid.test.ts › the stage fits a DualSense through the Gamepad API at every window size, the details panel docked',
      'webhid.test.ts › the stage fits an Xbox Wireless Controller at every window size, the details panel docked',
      'webhid.test.ts › the stage fits a Switch Pro Controller through WebHID at every window size, the details panel docked',
      'webhid.test.ts › the stage fits a leverless board through WebHID at every window size, the details panel docked',
      'webhid.test.ts › the stage fits a pad with no sticks at every window size, the details panel docked',
      'webhid.test.ts › every card keeps its frame as the cards go from one row to two to a row and back'
    ],
    'The details panel': [
      "screen.test.ts › from 45em the details panel is docked beside the stage, headed by the pad's name and tools",
      "screen.test.ts › the details' tabs show their names, or where those have no room, their icons alone",
      "screen.test.ts › the details panel's button hides and shows it at every width",
      "screen.test.ts › the details panel's edge sets its width, and its button moves it to the stage's other side, both kept"
    ],
    'The phone layouts': [
      "screen.test.ts › a phone's menu holds the details' tabs and the settings, over the drawing",
      'screen.test.ts › a phone held upright scrolls as a page, the drawing, Buttons and Sticks one under another',
      "screen.test.ts › on a phone, the pad tools' menus stay on the screen, however large its text",
      "screen.test.ts › on a touch phone › the menu's controls and rows are a finger's size",
      'screen.test.ts › on a phone held sideways › the drawing stands beside Sticks and Buttons, on one screen that nothing scrolls',
      "screen.test.ts › on a phone held sideways › a pad with sticks drawn as a leverless board has Opposite directions in Sticks' place",
      "screen.test.ts › the top bar's divider stands only before the controllers' own, and tabs take the name's room on a phone",
      "dialogs.test.ts › on a phone, the top bar's menu holds the mode and the language, and opens the dialogs"
    ],
    'The dialogs': [
      'dialogs.test.ts › About opens over the tester at its own address, and Back closes it',
      'dialogs.test.ts › the close button goes back too, so Forward opens the dialog again',
      'dialogs.test.ts › /about and /privacy are prerendered, and open with their dialog',
      'dialogs.test.ts › Feedback opens on a shallow route: the address stays, and Back closes it',
      'dialogs.test.ts › Feedback posts exactly what it shows, and only when Send is pressed',
      'dialogs.test.ts › the status bar says when a source needs attention, and its chip opens the input sources',
      'webhid.test.ts › where the browser has no WebHID, WebHID on a pad says what it measures and where it runs'
    ],
    'The "?"s that explain the screen\'s terms': [
      'explain.test.ts › a "?" opens two or three sentences in place, which Escape, a press beside them and the "?" again close',
      'explain.test.ts › a "?" opens from the keyboard: its explanation takes focus, Tab reaches Read more, and Escape gives it back',
      'explain.test.ts › Read more opens Help at the part it names, in a new tab beside the tester, and closes the explanation',
      'explain.test.ts › each term has one "?" in each view, the stage, the Controller tab and the Raw tab, which says it is not read only once',
      'explain.test.ts › a source\'s "?" says what its values say: through the browser\'s Gamepad API, the polling rate is not measurable here',
      'explain.test.ts › in the app, the Polling rate card\'s "?" says every report is counted, its figures have their own, and Read more opens Help\'s window',
      'explain.test.ts › on a phone, a "?" opens a sheet across the screen\'s foot, which Escape and a press beside it close',
      'explain.test.ts › in High contrast, light, the open "?" is filled, its question mark cut out of the disc',
      'explain.test.ts › in High contrast, dark, the open "?" is filled, its question mark cut out of the disc',
      'explain.test.ts › in forced colours, the open "?" is in Highlight, and its explanation keeps an edge',
      'webhid.test.ts › each card\'s "?" says what it shows, and its Read more leads to Help\'s article on it, in a new tab'
    ],
    'The languages, and the screen in each': [
      'languages.test.ts › in a browser that lists Simplified Chinese first › an English address opens in Chinese, its query and its part kept',
      'languages.test.ts › in a browser that lists Simplified Chinese first › English, saved by the picker, stays English',
      'languages.test.ts › in a browser that lists Simplified Chinese first › the picker saves the language it goes to, which then wins',
      'languages.test.ts › in a browser that lists Traditional Chinese, as Taiwan writes it › an English address opens in Traditional Chinese, not Simplified',
      'languages.test.ts › in a browser that lists Japanese first › an English address opens in Japanese',
      'languages.test.ts › in a browser that lists Japanese first › the status bar says AI translated it, and the mark opens Feedback',
      'languages.test.ts › in a browser that lists Japanese first › About says AI translated it, and its link opens Feedback over About',
      "languages.test.ts › in a browser that lists Japanese first › the phone's menu says so under the language, and the mark opens Feedback",
      'languages.test.ts › in a browser in English › a language a native speaker has reviewed, or English, says nothing of AI',
      'languages.test.ts › in a browser in English › Chinese, saved by the picker, wins on an English address',
      'languages.test.ts › in a browser in English › a link to a Chinese address opens in Chinese, whatever is saved',
      'languages.test.ts › in the app, the headline at / says what padbench does, without the browser',
      'languages.test.ts › in the app, the headline at /zh-Hans says what padbench does, without the browser',
      'languages.test.ts › in the app, the headline at /zh-Hant says what padbench does, without the browser',
      'languages.test.ts › in the app, the headline at /ja says what padbench does, without the browser',
      'translated.test.ts › the screen in Simplified Chinese, at 1440 by 900 in light, keeps its text in its boxes',
      'translated.test.ts › the screen in Simplified Chinese, on a phone held upright in light, keeps its text in its boxes',
      'translated.test.ts › the screen in Traditional Chinese, at 1440 by 900 in light, keeps its text in its boxes',
      'translated.test.ts › the screen in Traditional Chinese, on a phone held upright in light, keeps its text in its boxes',
      "translated.test.ts › Help's frame in Chinese takes Help's own language, and sends back to the Chinese tester",
      "translated.test.ts › Help on Traditional Chinese's pages is Simplified Chinese's, under a line saying so",
      'translated.test.ts › the screen in Japanese, at 1440 by 900 in light, keeps its text in its boxes',
      'translated.test.ts › the screen in Japanese, on a phone held upright in light, keeps its text in its boxes',
      "translated.test.ts › Help on Japanese's pages is English's, under a line saying so",
      "dialogs.test.ts › on a phone touched by a finger › the phone menu's language name fills its box, in the size of the text beside it",
      "head.test.ts › each page names itself in every language it is in, and Help where it isn't says noindex"
    ],
    "Help's links": [
      "help.test.ts › the tester's status bar, and the menu on a phone, open Help in a new tab",
      "help.test.ts › the landing leads a controller that doesn't show to Help's article on it",
      "help.test.ts › in the app, the tester's links into Help open Help's own window, and the tester stays",
      'screen.test.ts › Vibrate is offered where it can run, and the Controller tab lists what padbench reaches',
      'webhid.test.ts › each card\'s "?" says what it shows, and its Read more leads to Help\'s article on it, in a new tab'
    ],
    'The error notice': [
      'errors.test.ts › an error nothing caught shows a notice that copies its details'
    ],
    'The privacy test': [
      'privacy.test.ts › nothing goes anywhere but the page itself, and nothing is posted or remembered by cookie'
    ],
    'The budget test': [
      'budget.test.ts › a fast pad streams into the screen within the budget, its cards drawing, with each tab open'
    ]
  }
};

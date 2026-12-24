# How the repository is organised

padbench is one UI shown in two places, the website and the Windows app, plus the programs around
it. The repository has one folder per part:

| Folder | What it is | Language | Used by |
|---|---|---|---|
| [`web/`](../web) | The UI: every page, for the website and the app alike | Svelte, TypeScript | Both |
| [`desktop/`](../desktop) | The desktop app's host: the window, the tray, starting the engine | Rust (Tauri) | The app |
| [`worker/`](../worker) | The Cloudflare Worker behind padbench.com: the configuration that serves `web/build` as the website, the check run after each deploy, and `/api/feedback`, which keeps what the Feedback dialog sends in D1; for now `/api/seen`, which keeps the kinds of controller the website sees, with who sent them; later the report endpoint | wrangler config, TypeScript | The website |
| [`engine/`](../engine) | The program that reads controllers natively, `padengine.exe`, and the step that builds it for the app | C# (.NET) | The app |
| [`docs/`](.) | The plan, the setup guide, this page, and what was measured for an open decision | Markdown | People |

The root holds only what the whole repository shares: the commands (run `just` to list them), the
git and editor settings every file follows, and `shared/`, for files more than one
project uses. Everything specific to a part lives in that part's folder, down to its formatter,
its toolchain version and its package manager. Each part uses its own ecosystem's tools: pnpm and
Node for `web/` and `worker/`, cargo for `desktop/`, `dotnet` for `engine/`.

## How the parts fit together

```
The website                                The Windows app
-----------                                ---------------
a browser tab                              padbench.exe (desktop/)
  shows web/ (built to web/build,            shows web/ in its windows (WebView2), the
  served from padbench.com)                  tester's and Help's beside it: the same
                                             web/build, packed inside the app
  reads controllers itself, through          starts padengine.exe (engine/) beside it
  the browser's Gamepad API, and in          relays what the engine sends to the page
  Chrome and Edge through WebHID too,
  in a dedicated worker, chosen per pad,
  and a keyboard as a controller, in
  its focused test area

                                           padengine.exe (engine/)
                                             reads controllers through the OS: XInput, HID,
                                             and SDL3 to find and identify them
                                             sends JSON lines on stdout, takes commands on stdin
```

The page never needs to know which one it is in. Every way of reading a controller is a *source*
behind one contract (in `web/src/lib/input/`): in a browser the page uses the Gamepad API source,
and in Chrome and Edge WebHID's beside it for the pads a user approves; in the app it uses the
engine's.

## What the projects share

`web/`, `worker/`, `desktop/` and `engine/` are independent projects: each builds from its own
files, with its own tools. Their links to the website are by design: the app packs `web/build`, the
website's pages, and the Worker deploys it. Anything else that more than one of them uses has one home:

- **In `shared/`,** when no project owns it, such as the logo.
- **In the project that owns it,** when there is one, such as the UI's strings.

Nothing builds straight from another folder: a just recipe writes each project's copy, and the
copy is committed. Test data is the exception. Both sides' tests read it in place from `shared/`,
because they must test against the same bytes.

| Shared | Home | How the others get it |
|---|---|---|
| The UI | `web/src/` | The app packs `web/build`, the same pages the website serves |
| The logo and the name | `shared/brand/`: `logo.svg`, `logo-16.svg` for 16 pixels, and `name.svg` | `just icons` writes the app's icons into `desktop/icons/`, the website's favicons into `web/static/`, and the top bar's copies of the logo and the name into `web/src/lib/ui/brand/` |
| Sample engine messages and commands | `shared/protocol/` | The TypeScript, C# and host tests all read them in place |
| Captured HID reports | `shared/fixtures/hid/` | The TypeScript and C# tests both read them in place |
| Recordings of pads, through each source, the engine's included, so no one part owns them | `shared/fixtures/recordings/`, beside the captures | The website's Vitest and Playwright tests read them in place; the engine's do not, since the page writes and plays every recording, the engine's included |
| The tray menu's labels | `web/messages/`, translated with every other string (later) | `just gen` copies the tray's strings into `desktop/` |
| Controller models, by name | `web/static/models.json`, committed; `just models` regenerates it from SDL's lists, SDL_GameControllerDB, usb.ids and the records in `web/models/`, when a pin or a record changes | Nothing is copied: only the UI reads it, and the app's UI is `web/build`. The engine reports a pad's ids and USB name, and the UI names it |

## `web/`: the UI

A SvelteKit app, and with `worker/` one of the two parts that use Node and pnpm. Every page is prerendered to plain HTML
in `web/build/`, which is deployed as the website and packed into the Windows app.

```
web/
  package.json          the website's version, the UI's own dependencies (SvelteKit, Vite, Vitest,
                        Playwright, Paraglide, ESLint, Prettier, Three.js for the 3D games, and
                        Space Grotesk and JetBrains Mono, the page's fonts) and its Prettier
                        settings
  pnpm-lock.yaml        the exact version of every dependency, written by pnpm
  pnpm-workspace.yaml   pnpm's settings, such as the one-day hold on new releases; pnpm reads
                        them only from this file
  vite.config.ts        Vite, SvelteKit's configuration with the pages' security policy, the
                        language a build is for, fixed in Paraglide's runtime, each language's
                        missing messages pointed at its fallback's, the cascade layers' order
                        at the head of every stylesheet in development, `vite preview` serving
                        build/, and Vitest
  tsconfig.json
  eslint.config.js      lint rules for the UI: JavaScript, TypeScript and Svelte
  .prettierignore       what its formatter skips: generated and built files, static/,
                        project.inlang/, the lockfile
  playwright.config.ts  end-to-end tests against the built site, in Chromium, WebKit and Firefox
  messages/             every user-visible string, one JSON file per language (en.json first,
                        zh-Hans.json for Simplified Chinese, zh-Hant.json for Traditional,
                        ja.json for Japanese);
                        help/ holds Help's, the same way, which Paraglide reads with them;
                        translated/, each language's record of the English each translation
                        was made from, which `just translated` writes; and each language's
                        glossary, as zh-Hans.glossary.md, its words and style with their
                        sources
  models/               the hand-edited records `just models` reads (see below)
  project.inlang/       Paraglide's settings (it compiles messages/ into typed functions): the
                        languages in settings.json, and its strategy and how it writes addresses
                        in paraglide.config.js, which its command line and Vite plugin both read
  src/
    app.html            the page shell: language and text direction are filled in per page
    hooks.ts, hooks.server.ts   Paraglide's URL handling: /zh-Hans/... for Simplified Chinese
    hooks.client.ts     the global error handler: every error nothing else caught goes to the
                        notice that says something went wrong
    routes/             the pages: +layout.svelte wraps them all, and (tester)/ holds the tester,
                        whose +layout.svelte is the screen, with polling-rate-test/ (dedicated SEO
                        tool page sharing the live screen so connected controllers persist across
                        navigation), and about/ and privacy/,
                        the pages that open their dialog over it, whose +page.ts hands the dialog
                        to the screen with the page's first paint; help/ holds Help, whose +layout.svelte
                        frames its pages, as a site's pages on the website and as the app is in
                        Help's own window in the app: its home, the questions frequently asked
                        in faq/, and [article]/, the one route every article's page is
                        prerendered from; and sitemap.xml/, the sitemap, built from the pages'
                        files and Help's tree
    lib/                code shared by the pages (see below)
  scripts/              the website's generators, which Node runs directly: build.ts, which
                        `just build-web` runs, building the site once per language and merging
                        them into build/, icons.ts, which `just icons` runs, models.ts, which
                        `just models` runs, with its tests, version.ts, which `just gen` runs,
                        link-preview.ts, which `just link-preview` runs, translations.ts,
                        which `just translated` runs, with translations.test.ts, the check of
                        every translation, and release.ts, which `just version-web` runs, with
                        its tests
  static/               files served as they are: robots.txt, which names the sitemap, the
                        IndexNow verification key file, the
                        favicons, link-preview.png, the image a link to padbench.com shows,
                        and one for each other language, as link-preview-zh-Hans.png, which
                        `just link-preview` draws, language.js, which sends an English address
                        to the visitor's language before the page draws, mode.js, which puts
                        the saved mode on
                        the page before its first paint, and again as another page changes it,
                        and in the app, on Windows, or in a phone's browser, marks the page so,
                        models.json, which `just models` writes, version.json, the website's
                        version, which `just gen` writes (ignored), and _headers, the headers
                        Cloudflare sends with them
  tests/                Playwright end-to-end tests, head.test.ts among them, which reads each
                        page's head as search engines and link previews do, loading.test.ts,
                        what the home page loads before its first paint and after it, and that
                        English's pages carry no other language's words, languages.test.ts,
                        how a visitor gets a language, and that one nobody has reviewed says AI
                        translated it, tool-pages.test.ts, the dedicated /polling-rate-test page
                        and controller persistence across routes,
                        translated.test.ts, the screen in Chinese and Japanese
                        at every size, and each of Help's pages, checked for text past its box
                        and words left in English,
                        fighting.test.ts, which checks the fighting-game test finds each
                        command performed and plays it as the fighter's move,
                        shooter.test.ts, which checks the first-person shooter draws its view,
                        racing.test.ts, which checks the racing test draws its circuit and
                        steers by a fake engine's motion, and seen.test.ts, which serves the
                        built site as padbench.com and checks what it sends of a pad it sees;
                        and beside them images.ts, what the
                        games' tests read of a view's screenshots, help-words.ts, which reads
                        Help's words and pages from its messages, for the tests that go through
                        Help, and phone.ts, a phone's browser, for the tests of the phone's
                        layouts; and checklist.ts, the checklist of everything the tester does
                        on each source and the tests that cover it (see the plan's Tooling),
                        with checklist.test.ts, its unit test, which Vitest runs and
                        Playwright leaves alone
```

Inside `web/src/lib/`, as the plan lays out:

| Folder | Holds |
|---|---|
| `lib/` itself | `fallbacks.ts`, the language each language's missing messages come from before English's, which `vite.config.ts` applies to the compiled messages; `languages.ts`, padbench's languages: those each page is built in, which the language picker offers, those Help's pages are in, and those no native speaker has reviewed, which say AI translated them, with `languages.test.ts`, which also holds `static/language.js` to Paraglide's languages and addresses; and `messages.test.ts` and `paths.test.ts`, which check the messages compile and that no two files differ only by case |
| `input/` | The sources behind one contract (`contract.ts`, which also defines the engine's protocol): the Gamepad API (`gamepad.ts`, with `gamepad-clock.ts`, its timestamps in page time and how often the page reads it, and `gamepad-shape.ts`, what a pad with no standard layout gives beside its controls, its hat and its axes resting at -1, which the source imports once it has started), WebHID (`webhid.ts`, with `hid/`: the reader that runs in a dedicated worker or on the page, and writes the reports that rumble a pad and set its lights and trigger effects, the worker and its messages, the report formats and checksum the decoders and the output reports share, the motion calibration a Sony pad's own report gives (`calibration.ts`), the decoders, one file per controller model, the Switch Pro Controller's beside its link, which shakes hands with it to bring its full report and paces every write after (`switchpro-link.ts`), the Switch 2 Pro Controller's beside the link that rumbles it (`switch2pro-link.ts`), and the Steam Controller's beside the link that keeps its mouse and keyboard off and rumbles it (`steam-link.ts`), and the encoder of its HD rumble (`switchpro-rumble.ts`), the generic decoder a pad's report descriptor makes, which numbers its controls (`generic.ts`), `decoders.ts`, which lists them and says what counts as a controller, what the pickers list and the reader opens, the guided capture's steps and files (`capture.ts`) and the check of a decoder against a capture (`fixtures.ts`), `webhid-types.ts`, the WebHID types TypeScript lacks, and a Switch 2 Pro Controller's setup through WebUSB, which the reader makes before the pad sends anything: the step machine that writes its requests, says how it went and finds the sticks' calibration in what it read (`switch2-setup.ts`), what drives it through WebUSB for the reader, which loads the two as the first such pad opens (`switch2-usb.ts`), and `webusb-types.ts`, the WebUSB types TypeScript lacks; with `setups.svelte.ts`, how each such setup stands, which the stage shows), the keyboard read as a controller in a browser (`keyboard.ts`, with `keymap.ts`, the map from controls to keys, its GP2040-CE default and where it is kept), the engine in the app (`engine.ts`, with `lines.ts`, the parser that checks every engine line), a DualSense's haptics over USB (`haptics.ts`, its frequency steps and why it plays none, with `haptic-audio.svelte.ts`, which plays its tones in Chrome through Web Audio once its output is found, by `haptic-tone.ts`, which looks for the output and plays there, loaded only as the player first asks), and recordings: `recording.ts`, the format and the serializer that writes a pad's input as lines, `recorder.svelte.ts`, which sits between the sources and what names their controls, keeps every pad's latest state and records one pad when asked, and `recorded.svelte.ts`, the recorded source, which plays a recording back. `control-map.ts` names numbered controls by a map, between the sources and what they feed, `sdl-mapping.ts` converts SDL_GameControllerDB's mappings to maps, and `control-guess.ts` guesses at a pad's when no map names them, a generic HID pad's or one's the Gamepad API numbers as a HID pad's, or where its mapping cannot place them: its sticks and triggers from its descriptor, the order of its axes, or in Chrome which of them read anything but 0, its buttons from four presses and SDL_GameControllerDB's mappings of other pads. `controllers.svelte.ts` is what the sources feed and the components read, with `fighting-test.svelte.ts`, the fighting-game test's state: the pad it watches, the commands performed, the input history, the game and what the pad did that the game has yet to play, the side the fighter is on, and the dummy's settings, `dodge-test.svelte.ts`, the shoot 'em up test's: what the d-pad and the sticks report, and the game, `shooter-test.svelte.ts`, the first-person shooter test's: the pad it watches, what its right stick and triggers report, the game, and the look settings, which it keeps in this browser, and `racing-test.svelte.ts`, the racing test's: the pad it watches, what its motion sensors, its left stick and its triggers report, the game, and the settings, the steering's and the speed's unit, which it keeps in this browser; the controllers store keeps each of these two once its dialog has made it. For now, `seen.ts` tells padbench.com of each kind of controller the website sees there, the source reading it, and the site whose link led there, which the root layout sends from padbench.com alone (see the plan's Privacy); and `seen-checks.ts` posts Check every control results (summary, details text, and any map made) and guided capture maps to `/api/checks` on padbench.com alone, loaded only with the check and capture UI |
| `model/` | Named controls, their labels and the order they are shown in (`labels.ts`), the label sets the controller drawings use (`controls.ts`), numpad notation for directions (`notation.ts`), when a trigger counts as pressed (`triggers.ts`), Sony's trigger effects, the eleven bytes each takes and the trigger test's settings (`trigger-effects.ts`), a DualSense's player lights in the groups it lights together, and the light test's steps (`player-lights.ts`), how axes group into sticks and triggers for display, and how often their numbers change (`axes.ts`), which of its model's controls the Gamepad API leaves out (`unreported.ts`), what is measured of a pad as it is used (`stats.ts`: presses, chatter, the sticks' reach, the axes' ranges), where each stick rests once let go, from its releases, and so its drift (`rest.ts`), its motion sensors in their units (`motion.ts`), and its turn in space, added up from the gyroscope with gravity holding its tilt and its drift taken out, and where up is in the pad's own axes (`orientation.ts`), the fighting-game test's matcher, which finds the commands performed, the twelve motions and the two dashes, keeps the input history and gives a game what the pad did (`motions.ts`), with the commands it knows and the punches and kicks by position in `fighting.ts`, which the page needs before the matcher loads, the fighting-game test's game (`fight/`: the boxes its bodies and attacks are made of (`boxes.ts`), every move's frame data, the normals and the specials by strength (`moves.ts`), the move list, the one place each command is bound to the move it does and the button it is known by (`move-list.ts`), the fighter, walking, jumping, dashing, cancelling and waiting on what the pad did (`fighter.ts`), the dummy and its settings, blocking, reeling, falling and getting up (`dummy.ts`), and the game, its stage, sides, shots, hits, grab and hit-stop (`game.ts`)), the shoot 'em up test's readings of the d-pad and the sticks and its game, a plane flown between bullets (`dodge.ts`), on the field the tests' games are played on (`field.ts`), what a stick reports to the tests' games, its dead zone, the angles it reaches, how far it reaches and its smallest step (`stick-readings.ts`), what a trigger reports to them, where it rests, its smallest step, its press and release points, and as a pedal the most it reads, its levels and how much it wanders while held (`trigger-readings.ts`), how much a reading wanders while held steady (`held.ts`), how a push or a turn becomes what a game does with it, by a response curve (`response.ts`), the first-person shooter test's game and readings (`shooter/`: the arena, its boxes, bodies kept out of them, rays, and the bots' grid and paths (`arena.ts`), the player, turned by the look settings and moved, jumping and sprinting (`player.ts`), the rifle, its spread and recoil (`weapon.ts`), the bots, patrolling, chasing and shooting back, and how hard each wave is (`bots.ts`), the game, its waves, health and starting over (`game.ts`), and what the right stick and the triggers report (`readings.ts`)), the racing test's game and readings (`racing/`: the circuit, laid from its pieces, its kerbs, grass, barriers and tilt, and where a point is on it (`track.ts`), the car, its tyres, its weight moving, its assists and the barrier (`car.ts`), the steering, the pad turned as a wheel or the stick, and the steering settings (`steering.ts`), what the pad feels, its triggers' effects and its rumble (`feedback.ts`), the speed in km/h or mph, and which it starts in by the browser's language (`speed.ts`), the game (`game.ts`), and what the motion sensors, the stick and the pedals report (`readings.ts`)), placing things by seeded random numbers (`seeded.ts`), the SOCD check and the pairs of opposite directions a pad reported together (`socd.ts`), the check of every control, a walk through a pad while it is recorded to send, which maps a pad whose controls are only numbered (`pad-check.ts`), the time between reports (`intervals.ts`), and the last five seconds of the motion sensors, with each trace's columns of them, kept from frame to frame (`motion-history.ts`); the controller models (`models.ts`), which reads `models.json` and recognises each device from it: its model, its family, the layout and label set to propose, and what fits when nothing settles it; later their spec sheets (`specs.json`), and diagnostics such as report rate |
| `ui/` | Svelte components. `ui/screen/` holds the screen's frame (see the plan's The screen): `Screen.svelte`, the grid at its three widths and a phone's two layouts, held upright and sideways, with `screen-state.svelte.ts`, what it shows (the source each pad is read through, the Gamepad API or WebHID, kept per pad for the visit and remembered per device key as the one a pad of that model starts in, the chosen controller, or all of them, the controller models it recognises each device by, each device's layout and label set, as they propose or as chosen, remembered per device key, the vibration test playing, and the control a tile in the Buttons card rings on the drawing for a moment); `TopBar.svelte` with `AddController.svelte` ("+", which adds a controller the Gamepad API does not list, through WebHID) and `ControllerTabs.svelte` (each controller's tab while there are several, by its number and its brand, or its number alone as room allows, "+N", All and keyboard mode's toggle), `Menu.svelte`; in the app, `WindowControls.svelte` and `window.ts`, the title bar the app draws itself, with the ways between the tester's window and Help's: the links into Help, which open it in a new tab on the website and in Help's window in the app, and Help's way back; `PadName.svelte`, the chosen pad's name heading the stage, with what a copied id presents it as and a recording's mark under it, which opens its Controller tab; `PadTools.svelte`, its tools at the heading's end: `SourceSwitch.svelte`, "Gamepad API | WebHID", the source it is read through, with its "?", Layout, `LayoutPicker.svelte`, which opens the layouts, Games, `TestsMenu.svelte`, which opens the tests the pad can take, a line after it where a tool that writes to the pad follows, Vibrate, with `ui/vibrate.ts`, which source rumbles a pad and whether it can, and the vibration test it plays, each motor on its own and then both, Light and Triggers, which open the PlayStation stage's panels' cards, Light, which opens Nintendo's, and Vibrate, which opens the motor test's card on the PlayStation, Nintendo and Xbox stages; `Stage.svelte`, the drawing, with `playstation.ts`, which pad gets the PlayStation stage, and whether its panels and its motor test can show, `nintendo.ts`, which pad gets Nintendo's stage, `xbox.ts`, which pad gets Xbox's stage and whether its motor test can show, and `Landing.svelte`, the website's disconnected `<h1>` banner and 12-column interactive standby workbench bento alongside the app's compact empty state over the demo pad, with its link to Help for a controller that doesn't show; `PollingWorkbench.svelte`, the focused standby and live workbench for `/polling-rate-test`; `DetailsPanel.svelte`, with `PanelEdge.svelte`, its edge beside the stage, which sets its width; `StatusBar.svelte`, whose chip for the debugging details holds Open recording; and `PhoneMenu.svelte`, the phone's menu at the top bar's end, a panel of tabs over the stage: the Raw panel and Settings (`PhoneSettings.svelte`), the mode, the language, tool links, Games and Help, and Open recording too while they are shown. `ui/landing/` holds the website's below-the-fold SEO reference and FAQ components (`HomeContent.svelte`, `PollingContent.svelte`, `WebFooter.svelte`) and their shared `FAQPage` structured-data definitions (`faq-data.ts`, `home-faqs.ts`, `polling-faqs.ts`). In `ui/screen/` too: `Notices.svelte`, the stage's notices, with `PadNotice.svelte`, the three about the pad shown, its buttons only numbered, its buttons named by a guess, or its drawing a guess, and `pad-notices.ts`, which of them are due, both of which come with the later parts, as does `OtherNotice.svelte`, the notice of a device the browser lists as a gamepad that is no controller, as a headset, which `ui/others.svelte.ts`, a later part too, names; `Cards.svelte`, the cards, which the stage places in one row under the drawing, beside the drawing and under it, or under it, two to a row or one under another, the stage's panels' cards among them, first, right under the drawing, in a row of their own where the stage has room for them all, or beside it in Motion's place and Polling rate's, and which it scales, up where it has room to spare and down where it is short, while the drawing takes the room they leave, as `fit.ts` works out, from the stage's size and what it measures of them, among the later parts; and `tabs.ts`, the details panel's tabs. `ui/dialogs/` holds the dialogs (see the plan's Dialogs): `Dialog.svelte`, the frame each is drawn in; `Dialogs.svelte`, which opens the one the address or the history entry names, by `dialogs.ts`; `AboutDialog.svelte`, `PrivacyDialog.svelte`, `FeedbackDialog.svelte`, `SourcesDialog.svelte`, `FightingTestDialog.svelte`, the fighting-game test, its view drawn in 2D, with the input history over it, beside the commands, `DodgeTestDialog.svelte`, the shoot 'em up test, its game a `GameLayout.svelte` in `ui/games/` of its field, a `Field.svelte`, the sea `ui/games/dodge/` draws under the canvas its view draws what moves on, beside its readings, each a `Reading.svelte`, stepped once a frame by `frames.ts`, `ShooterTestDialog.svelte`, the first-person shooter test, its view drawn in 3D beside its readings, each a `Reading.svelte`, and its look settings, and `RacingTestDialog.svelte`, the racing test, its view drawn in 3D beside its readings and its settings, whose card at the top says why the stick steers where it does, writing the pad's trigger effects and rumble as it is driven. Every game drawn on a canvas shares the groundwork in `ui/games/`: `GameView.svelte`, the view, its canvas, what a game shows over it, what it says where the browser cannot draw it, and Fullscreen, `loop.ts`, the fixed-step loop, which steps a game at its own rate, 120 times a second for the 3D games and 60 for the fighting-game test, drawn between its steps, and stops while the page is hidden, `pixels.ts`, how many device pixels a view draws at, `actions.ts`, the map from a pad's controls to a game's actions and the pad's turn, and `GameTop.svelte`, every game's top, what it is in a line and beside it the card naming the pad and the source reading it, with Use WebHID where WebHID would read it, here or in Chrome or Edge, with `source-note.ts`, what the card says, and the reading a game follows the pad to once WebHID is chosen. The 3D games' own is in `ui/games/3d/`: `view.ts`, Three.js's renderer in the game's view, sized with it, its WebGL context given back as it goes, `world.ts`, the lights, sky, materials and shapes its worlds are made of, strips laid along a path, as a road is, and the stripes a kerb is painted in among them, and `chase.ts`, the chase camera, which follows what it is given from behind, a little late. In `ui/games/fight/`, the fighting-game test's drawing, which reads only the game's state: `rig.ts`, the fighters' frame, its bones, a pose by the angle of each, the joints it puts where and the easing between poses, `poses.ts`, the key poses of every action and move, the fighter's and the dummy's, `shapes.ts`, the outlined, two-tone shapes they are drawn from, `fighter-art.ts` and `dummy-art.ts`, the martial artist and the training dummy as drawn, `stage.ts`, the dojo, drawn once at the view's size, `effects.ts`, the shadows, sparks, rings, dust, shots, the Grand Flare's blast, smears and a super's glow, `scene.ts`, each frame as drawn, the bodies eased into what they start, `view.ts`, the 2D canvas, sized as the 3D games' are, and `commands.ts`, each command as players know it and the name of its move; with `Hud.svelte`, what shows over the view, `InputHistory.svelte`, the input history down the view's left side, `CommandList.svelte`, the commands, which scroll by themselves beside the view, and `DummySettings.svelte`, the dummy's settings, on one line above it. In `ui/games/dodge/`, the shoot 'em up's own: `sea.ts`, the sea's shapes, its islands, woods, village and clouds, made once from seeded curves, `Sea.svelte`, the sea as drawn, a layer of its own under the planes, and `view.ts`, the 2D canvas over it, which draws what moves each frame straight from the game's state. In `ui/games/shooter/`, the shooter's own: `scene.ts`, its world as Three.js draws it, `Hud.svelte`, what it shows over its view, and `LookSettings.svelte`, its look settings; and in `ui/games/racing/`, the racing test's own: `scene.ts`, its circuit, its scenery and its car as Three.js draws them, and its two cameras, `Hud.svelte`, what it shows over its view, its steering wheel, pedals and speed among it, and `RacingSettings.svelte`, its settings, `AppDialog.svelte`, Get the Windows app, `GuessDialog.svelte`, the four presses that guess a generic pad's buttons, which the stage's notice opens, kept in step with the pad by `ui/guess.ts`, `WebHidDialog.svelte`, WebHID where the browser has none, `SwitchDialog.svelte`, the warning before a write switches a Bluetooth Sony pad to its full report, and `SocdDialog.svelte`, the SOCD check, which Games and the Opposite directions card open; and `test-details.ts`, the test details as text. In `ui/` itself: `LivePad.svelte`, the drawing driven by live input, fingers on the touchpad included; `ButtonsCard.svelte`, the Buttons card, a tile for each control, each a button that rings its control on the drawing, in its frame, `ButtonsFrame.svelte`, which the cards show before any pad too; `PressTimes.svelte`, how long each control's latest presses were held, by it on the drawing, with `press-times.ts`, how a press time is said and which side of its control a stack stands on; `SticksCard.svelte`, the Sticks card, in its frame, `SticksFrame.svelte`, which the cards show before any pad too, its circles each a `StickCircle.svelte`; `DirectionsCard.svelte`, the 8-way D-pad compass card in Sticks' slot for stickless non-leverless layouts; `TriggersCard.svelte`, the Triggers travel and threshold card (`0–100%` L2/LT and R2/RT travel gauges, Peak, Min, State and Reset, or digital click tiles on click-trigger layouts); `GamesCard.svelte`, the four playable test mini-games card in Vibrate's slot when rumble is unavailable; `SocdCard.svelte`, the Opposite directions card, for a leverless layout or the keyboard, with `SocdResults.svelte`, what the SOCD check or play found, which the Controller tab shows too, and `OppositeDirections.svelte`, the check itself, a step at a time, in its dialog; `RateCard.svelte`, the Polling rate card, with the intervals between reports and their histogram, plus on-demand Gamepad API movement sampling and a WebHID switch prompt; `MotionCard.svelte`, the Motion card, the 3D pad, with `MotionTraces.svelte`, the sensors over the last five seconds, beside it or under it; `TriggerMeters.svelte` and `PadStatus.svelte`, the trigger meters beside the triggers, drawn each frame by `meters.ts`, which draws the Buttons card's tiles' pulls too, and `stage-meters.ts`, which triggers have one, apart from the drawing so the stage asks it at its first paint without loading that, with the effect the trigger test set on a DualSense, and the connection and battery on the stage, with `colours.ts`, the tokens resolved for a canvas, `canvas-box.ts`, a canvas's size as the page lays it out, for the frame loops that draw into one, and `battery.ts`, a battery's level in words, for the stage and the Controller tab; `LeverlessDirections.svelte`, the toggle on a leverless board's drawing between its directions drawn as round buttons and as keyboard keys; `LabelSets.svelte`, the label sets along the top edge of every drawing but a pad's own; the PlayStation stage's `TriggerTest.svelte`, the trigger test's card, a part for each trigger, `LightPanel.svelte`, its light card, a part for each light with its test; Nintendo's stage's `SwitchLightPanel.svelte`, its light card, with a Switch Pro Controller's player lights as it reports them and its Home ring, each with its test, or a Switch 2 Pro Controller's player lights alone; `MotorTest.svelte`, the motor test's card the three stages share, the strength, a Switch Pro Controller's frequency and a DualSense's over USB, shared by a row for each motor, a grip's or an Xbox pad's trigger's, each with Play and Sweep, with `trigger-motors.ts`, why the triggers' cannot run where they cannot, and `FrequencyNote.svelte`, the line at its foot that says why a DualSense plays no frequencies, and offers to find its audio in Chrome; `PanelSource.svelte`, what any of them says where nothing here can set what it sets; `pad-writes.svelte.ts`, what they set on each pad and how it is put back, the pad whose player lights the light test is counting, and the tone or the rumble the motor test plays, an Xbox pad's trigger motors among them, through WebHID, the engine, the Gamepad API or the browser's audio, beside how a Switch 2 Pro Controller's setup through WebUSB stands; `PadSetup.svelte`, what the stage says in place of its drawing while that setup waits, with Set it up, which opens WebUSB's picker, and Try again; `UsbReach.svelte`, Allow through WebUSB, or Try again, which the light card and the Sticks card offer for a pad that reports set up already, with no pad through WebUSB known to be it, by `usb-reach.ts`; and `lights.ts`, what a pad's player lights show, in words; `ControllerDetails.svelte`, a controller's details, whose tabs are in `ui/details/` (Controller, `ControllerTab.svelte`, with `Identity.svelte`, what the pad is, its report rate and the source reading it, with Forget or Use WebHID, how it is drawn, with Change, which opens `ui/screen/LayoutPicker.svelte`'s choices, and what padbench can play or set on it, by `ui/pad-features.ts`, `SendDetails.svelte`, its details to send, Copy details, by `copy-details.ts`, which the Raw tab's shares, and Check every control, which opens its guide, `dialogs/CheckDialog.svelte`, the two kept in step by `ui/check.ts`, and what the SOCD check found, once something is, by `ui/SocdResults.svelte`; and Raw, `RawTab.svelte`, with `HidCollections.svelte`, a HID pad's collections laid out to be read, `RawLive.svelte`, the raw buttons and axes live, each beside where it sits in the pad's reports, `BounceList.svelte`, every bounce, where the source counts chatter, `ui/Axes.svelte`, each axis as padbench reads it, with the lowest and highest it reached, `ui/MotionReadout.svelte`, the tilt and the sensors' values, and `CompareReadings.svelte`, how a pad's two readings compare); `pad-source.ts`, how a pad's source is chosen: its segments, which a phone or tablet never shows, the links to WebHID, "+" and the picker, and the offer of WebHID the games are handed, `RawReports.svelte`, the raw report view at the Raw tab's end, with `ReportCapture.svelte`, the guided capture, and `pad-names.svelte.ts`, which map names a pad's numbered controls: its record's, or the one its guided capture or check gave, kept in this browser; and failing them `guesses.svelte.ts`, a later part, SDL_GameControllerDB's mapping, completed by the guess at the sticks and triggers it cannot place, or the guess, with the buttons pressed for it, kept in this browser too; `ExtrasReadout.svelte`, a pad's touchpad and battery in the Raw tab, and whether its motion is read and calibrated, with `extras.ts`, what it says of each, which Copy details says too; keyboard mode's `KeyboardToggle.svelte` and `KeyboardMode.svelte` (its key mapping, and its test area in a browser, `KeyboardArea.svelte`, which the Raw tab has too, over the buttons live, and the SOCD check's block and the check of every control's guide while either runs), sharing `keyboard-mode.svelte.ts`, which also says when a dialog has the area; `Announcer.svelte`, what screen readers are told as it happens; `Explain.svelte`, a "?" beside what needs explaining or a card's title, heard by its question, and `Explanation.svelte`, the explanation the open one shows, a popover by it on a computer and a sheet on a phone, in a native dialog over the page, with Read more into Help, the "?" open kept by `explaining.svelte.ts`, all with the later parts (see the plan's Help center); `recording.ts`, saving a recording the recorder made, as a file on the device, or handing it to the share sheet, and reading the one chosen with Open recording, for the recorded source to play; `RecordingDetails.svelte`, a later part that draws nothing and has every recording saved with its pad's details; `later.svelte.ts`, which loads the tester's later parts once the page has painted, what only a pad shows and the dialogs but the games, About and Privacy among them, as the chunk `later-parts.ts` names, `later-context.ts`, which passes access to those parts down to child tool routes without splitting `later.svelte.ts` out of the layout chunk, and `on-demand.svelte.ts`, how it and each game, which `Dialogs.svelte` loads as its dialog first opens, are loaded (see the plan's Performance); `ErrorNotice.svelte`, the notice the global error handler shows over any page, with `errors.svelte.ts`, the errors it keeps and the details it copies; `ControlLabel.svelte`, a control's label as text, with its symbol or icon drawn as the drawing draws it, by `control-glyph.ts`, and `LabelledMessage.svelte`, a message that names controls, each drawn so; `Pad3D.svelte`, the 3D pad in the Motion card, with `pad3d.ts`, its shape and how it is turned and seen; `socd-text.ts`, what the SOCD check says, for the Controller tab; `motion-names.ts`, the motions' common names and their arrows, and the attacks' names, for the fighting-game test, whose arrows the shoot 'em up test's diagonals share; `Brand.svelte`, the logo and the name; `PageHead.svelte`, a page's title and description, and its preview tags from them; `ModePicker.svelte`, `SkinToggle.svelte` and `LanguagePicker.svelte`; `TranslationNote.svelte`, the line a language no native speaker has reviewed says of itself, in About; `Icon.svelte`; `drawn.ts`, which controls a drawing shows; `names.ts`, how controllers, their tabs and the families they present as are named; `WhichPad.svelte`, "Which pad is this?" in the Controller tab, with its search over every model; and `headings.ts`, what takes focus when a control a keyboard user was on goes away: the controllers' heading, or the chosen pad's name. `ui/pad/` holds the controller drawings, each drawn in `PadFrame.svelte`, the frame and the styles they share, which the empty stage's pad draws in alone, and chosen between by `PadDrawing.svelte`; the pads drawn as themselves among them (`skins.ts`, which says which pads are drawn so and what the page needs of each drawing, its box and where its connection sits): the DualSense and the DualShock 4 (`SonyPad.svelte`, from the table in `sony-pads.ts`, with `sony.ts` saying which pads present as one, for the PlayStation stage, with the lens that shows a DualSense's player lights magnified while the light test counts them), the Switch Pro Controller and the Switch 2 Pro Controller (`NintendoPad.svelte`, from the table in `nintendo.ts`, each traced from a photograph of the pad, with a Switch Pro Controller's player lights as it reports them and its Home ring as padbench last left it), and the Xbox One controller, the Series X\|S's Xbox Wireless Controller and the Elite Series 2 (`XboxPad.svelte`, from the table in `xbox-pads.ts` and `xbox-series-pad.ts`, each traced from a photograph of the pad, with `XboxSeriesPreview.svelte` drawing the Series X\|S outline on disconnected first paint without pulling the other drawings in, and `xbox.ts` saying which models and ids are drawn so), and Valve's Steam Controller (`SteamPad.svelte`, from the table in `steam-pad.ts`, traced from Valve's front render of the pad, with `steam.ts` saying which model and ids are drawn so), with `ShouldersBehind.svelte`, the shoulders and analog triggers every pad has behind its body, these and the pads drawn for their labels and the fight pads, which `Pad.svelte` draws from the layouts in `pads.ts` and the outlines in `outlines.ts`, and `geometry.ts`, what the drawings' tests measure them with; and `Motors.svelte`, the motors every drawing with grips shows in them while Vibrate tests them, and an Xbox pad's on its triggers while the motor test plays one; and `ui/brand/` the copies of the logo and the name that `just icons` writes |
| `styles/` | padbench's own small CSS framework (see the plan's Styling): `index.css`, which the root layout imports and which orders the cascade layers, then `reset.css`, `tokens.css` (the seed and meaning tokens), `skin-contrast.css` (High contrast, as meaning tokens), `base.css` (the page's defaults, Windows' scroll bars among them), `components.css` (the primitives components use by class) and `utilities.css`; and `mode.ts`, which saves the mode and the skin and puts them on the page |
| `paraglide/` | Compiled messages, generated by `just gen`; never edited, never committed |
| `help/` | Help (see the plan's Help center), its code apart from its content, whose pages `tests/help.test.ts` checks end to end. The code: `tree.ts`, the shape of Help's tree, its sections, their articles in order and each article's anchors with their headings, and `helpHref`, Help's address for any of them in the page's language, typed so a link to what the tree lacks does not compile, with `tree.test.ts`, which holds the tree to the components in `content/articles/`, the routes in `routes/help/` and the names of its messages; `faq.ts`, the shape of a question frequently asked; `entries.ts`, the parts of Help the tester links to, the landing and the Controller tab; `explain.ts`, the shape of what a "?" says and the choice of a source's by the contract's values, with `explain.test.ts`, which holds every "?" to a part the tree has and a source's to its values; `HelpNav.svelte`, Help's navigation; `Article.svelte`, an article's frame, its section, its name and what is on the page, with the article's own plain markup styled inside it; `Figure.svelte`, a figure's frame; `WebOrApp.svelte`, a paragraph worded for the website or the app; `SeeAlso.svelte`, a link to another part of Help; `where.ts`, the reader's system and browser, told on their device for What works where to mark, with `where.test.ts`; and `capabilities.test.ts`, which fails on a value of the contract's closed lists of what a source can do that no part of Help explains. The content, in `content/`, which a change to what Help says, or how it is arranged, touches with Help's messages and nothing else: `tree.ts`, the sections, their articles and each article's anchors; `faq.ts`, the questions, where each reads more and those Help's home shows; `capabilities.ts`, the part of an article that explains each value of those lists; `explain.ts`, what each of the tester's "?"s asks and says and the part of Help it opens, and the sentence each of a source's values says; `articles/`, one component per article, such as `Sticks.svelte`, which its page shows; and `figures/`, the drawings articles explain with, drawn to scale in the tokens' colours |

Unit tests sit next to the code they test, as `*.test.ts` (Vitest), the checklist's in `tests/`
among them. `web/scripts/` holds the website's generators: `.ts` files that Node runs directly,
checked by the website's own TypeScript, Prettier and unit tests. `icons.ts` draws every icon and
favicon from `shared/brand/`, with the Tauri CLI, and packs the `.ico` files itself, since their
16-pixel size comes from `logo-16.svg`. `models.ts` writes `static/models.json` from SDL's lists,
SDL_GameControllerDB and usb.ids, which it downloads at the versions it pins and checks against
their SHA-256, and the records in `web/models/`; from milestone 13 it writes `specs.json` too.
`version.ts` writes `static/version.json`, the website's version from `package.json`, which the
build serves as it is. `link-preview.ts` draws `static/link-preview.png` from the built site in
Playwright's Chromium: the top bar's lockup, the landing's headline, set in the page's own Space
Grotesk so it looks the same on every machine, and the pad drawing, with a pad faked through the
Gamepad API. `release.ts` prepares a release of the website (see the plan's Releases): it sets the
version in `package.json` and writes the release notes to the root's `dist/`, from the commits since
the last `web-v` tag.

`web/models/` holds those records, edited by hand, with a README of their fields: `overrides.json`,
which corrects the lists (copied ids, names, layouts, makers, names that propose a layout or say
nothing, and the makers' names browsers put first) and maps the controls of ids every pad presenting
them reports alike, and one record per curated pad, named by its model id, with its ids per mode and
connection, its name patterns and the maps that name a mode's numbered controls, and from milestone
11 its spec sheet. The website's unit tests check them, and that `models.json` is written from them,
through a digest of them it keeps.

## `worker/`: the Cloudflare Worker

The Worker behind padbench.com, a pnpm project of its own. wrangler deploys `web/build` as its
static assets, at padbench.com only, which are served without running any code, and
`check-deploy.ts` checks the result, and that the zone's own redirect sends www.padbench.com there.
Only `/api/*` runs the Worker's code: for now `/api/feedback`, which keeps what the Feedback dialog
sends in D1, Cloudflare's database, for a year, and `just feedback` prints it; `/api/seen`,
which keeps the kinds of controller the website sees for 90 days, and those it could only number
for good, without their senders, with how the page read each, the
site that led the visitor there and the sender's IP address, browser, system, country, city and
network, while the developer learns
whether anyone uses padbench, and `just seen` prints them or writes them as CSV; and `/api/checks`,
which keeps Check every control results (summary, details text, and any map made) and guided
capture maps for 90 days (keeping rows with maps and their details, browser and system permanently,
with IP, location and network information removed), which
`just checks` prints or aggregates with `--maps`. The report endpoint joins in
milestone 13. The endpoints are plain TypeScript on the standard `Request` and `Response`, with
Cloudflare's bindings behind one thin adapter, `src/index.ts`.

```
worker/
  package.json          wrangler, TypeScript, Prettier and ESLint, with Prettier's settings; the
                        scripts `just worker-dev`, `just worker-test`, `just worker-check` and
                        `just deploy-web` run, the deploy's applying the database's migrations
  pnpm-lock.yaml        the exact version of every dependency, written by pnpm
  pnpm-workspace.yaml   pnpm's settings: the one-day hold on new releases, and the only
                        dependencies allowed to run install scripts
  wrangler.jsonc        the Worker: its name, web/build as its assets with /api/* run first,
                        padbench.com as its only address, and its bindings: the D1 database by
                        name, the rate limiters, the daily purge's Cron Trigger and its logs
  src/
    index.ts            the adapter: Cloudflare's bindings made into what each endpoint needs,
                        the routes, and the daily purge
    http.ts             what the endpoints share of reading a request and answering it
    feedback.ts         POST /api/feedback: who may post, the rate limit, the checks on what is
                        sent, the honeypot, and keeping it
    feedback.test.ts    its tests, on plain Requests with the platform faked, run by Node's own
                        runner
    seen.ts             POST /api/seen, for now: who may send it, the rate limit, the checks on
                        what is sent, the site that led there among it, and keeping it with
                        the sender's IP address, the browser and system its user agent names,
                        and the country, city and network Cloudflare gives for it; with
                        seen.test.ts, its tests
    checks.ts           POST /api/checks, for now: validates and stores Check every control results
                        (summary, details text, and any control map) and guided capture maps with
                        sender metadata and daily purge; with checks.test.ts, its tests
  migrations/           the database's tables, in plain SQL, numbered in the order D1 applies them
  read.ts               what the readers share: their arguments, a query through wrangler, and
                        rows written as CSV; with read.test.ts, its tests, which the Worker's
                        test command runs beside src/'s
  read-feedback.ts      `just feedback`: the latest messages
  checks-view.ts        visitor/device grouping, usage tallies, and player-map aggregation for
                        `just checks`; with checks-view.test.ts, its tests
  read-checks.ts        `just checks`: prints Check every control usage counts and latest results
                        with details, `--rows` for one-line summaries, or `--maps` for unverified
                        player maps
  devices.ts            what `just seen` makes of the controllers seen: the visitors (by IPv4
                        address or IPv6 /64) and devices (also split by browser and system) that
                        sent them, whether each is new or returned, what kind of controller each
                        row is, how many count each thing, what each UTC day or week saw, the pads
                        the page could not name, and the rows of the latest days alone; with
                        devices.test.ts, its tests, run beside read.test.ts
  read-seen.ts          `just seen`: how many were seen, since when, from how many visitors (new
                        and returned), across how many devices and in how many countries, how many
                        visitors each system, browser, country, referrer, controller and source
                        counts, and the latest visitors marked new or returned with their referrers
                        and controllers (or devices with --devices); or, with --rows, the latest
                        rows, and with --csv, all of them in dist/seen.csv, each with its
                        visitor's (or device's) number; or, with --days or --weeks, the trend: each
                        UTC day's or week's visitors, new and returned, devices and rows, or with
                        --by, its visitors by referrer, country, system, browser, controller or
                        source; or, with --unmapped, the pads the page could not name; any of them,
                        with --since, of the latest days alone
  forget-seen.ts        `just forget <ip>`: deletes every controller seen from one IP address,
                        as the developer's own testing leaves them, after showing what the
                        address holds and asking
  check-deploy.ts       run after every deploy: fails if the live pages, asked for as a browser
                        asks for them, carry an injected script, Speed Brain's header, a cookie
                        or a script from another origin, if www.padbench.com does not
                        redirect to padbench.com, or if the IndexNow key file is missing
  indexnow.ts           `just indexnow`: checks the live key file and posts every address in
                        padbench.com/sitemap.xml to IndexNow; with indexnow.test.ts, its tests
  tsconfig.json         type-checks the Worker's TypeScript, which Node runs without compiling
                        and wrangler bundles as it deploys
  eslint.config.js      its lint rules, the recommended ones the website's start from
  .prettierignore       what its formatter skips: wrangler's local state, the lockfile
  .wrangler/            wrangler's local state, `just worker-dev`'s database among it (ignored)
  node_modules/         installed dependencies (ignored)
```

## `desktop/`: the desktop app's host

A Tauri 2 app, in Rust. It has no UI of its own: it opens the tester's window, which shows `web/`,
and Help's beside it when asked, starts the engine, and relays between them. The pages reach it
only through the app's own commands, which a capability file for each window allows, and nothing
else: in the tester's window, `engine_attach` and `engine_send` for the engine, `window_control`
and `window_maximized` for the title bar the page draws itself, and `help_open`, which opens
Help's window; in Help's, the title bar's two and `tester_show`, which brings the tester's window
forward. The same folder builds the Windows app now, and the Mac and Linux apps later, each on its
own OS. It is run and built with the Tauri CLI that cargo installs, `cargo tauri`, so it has no
JavaScript of its own.

```
desktop/
  Cargo.toml, Cargo.lock    the Rust package and its locked dependencies
  build.rs                  Tauri's build step, which also declares the app's own commands, so
                            each needs a permission
  tauri.conf.json           the app: its name, version and identifier, where web/build is, the
                            tester's window, the installer, and the engine it bundles
                            (externalBin)
  src/main.rs               the entry point
  src/lib.rs                the app: the engine's two commands the page invokes, detaching the
                            page when it navigates or its window closes, and closing Help's
                            window with the tester's
  src/window.rs             the two commands a page's title bar invokes: minimise, maximise
                            or restore, close, drag, the window's menu, and whether the window
                            is maximised; and the browser shortcuts, off in a released app
  src/help.rs               Help's window: which pages it may show, opening it or taking the
                            open one to a page (help_open), its mark on its pages, and the way
                            back to the tester's window (tester_show)
  src/engine.rs             starts the engine beside the exe and reads what it writes
  src/job.rs                the Windows Job Object that ends the engine when the host ends
  src/relay.rs              which page gets the engine's lines, and every line written to it
  src/protocol.rs           the commands the page may send and the host writes, as closed enums
  src/lines.rs              splits the engine's output into lines, dropping broken ones
  rust-toolchain.toml       the Rust version, which rustup reads when cargo runs in here
  capabilities/             what the page in each window may ask the host to do, and nothing
                            else: default.json, the tester's window's five commands, and
                            help.json, Help's window's three, none of them the engine's
  permissions/autogenerated/  the permissions tauri-build writes for those commands (ignored)
  icons/                    the app's icons, which `just icons` draws from shared/brand/
  binaries/                 the compiled engine, put here by engine/build.cs (ignored)
  target/                   Cargo's build output (ignored)
```

## `engine/`: reading controllers natively

A C# program, compiled ahead of time with .NET NativeAOT into one `padengine.exe` that needs no
.NET runtime installed. Only the desktop app uses it; the website reads controllers through the
browser. It talks to the host in JSON lines over stdin and stdout, and exits when its stdin closes.

```
engine/
  Padbench.Engine.slnx      the solution: the four projects below
  Directory.Build.props     settings they share: .NET 10, warnings as errors, and a version that
                            the build replaces with the desktop app's
  global.json               the .NET SDK version, and the test runner `dotnet test` uses
  build.cs                  compiles padengine for a target (this machine, or --target) and puts
                            it in desktop/binaries/ under the name Tauri expects; .NET runs the
                            file directly, and `just engine-build` runs it
  Engine.Core/              the platform-free core: the protocol's messages and commands and their
                            JSON, the stdin reader and command parser, the session that answers the
                            page and batches input, and the one writer thread; in Hid/, the report
                            decoders, as WebHID's, one per controller model (DualSense.cs,
                            DualShock4.cs, SwitchPro.cs, Switch2Pro.cs, Steam.cs), the Sony pads'
                            each with the output report that sets its motors, lights and trigger
                            effects, the Switch Pro Controller's with its link, the handshake that
                            brings its full report and the paced writes after it (SwitchProLink.cs),
                            and the HD rumble its actuators take (SwitchProRumble.cs), the Switch 2
                            Pro Controller's with its setup, the requests that start its reports
                            and the sticks' calibration its memory gives (Switch2Setup.cs), the
                            same step machine as WebHID's, and its link, which rumbles it
                            (Switch2ProLink.cs), and the Steam Controller's with its link, which
                            keeps its mouse and keyboard off and rumbles it (SteamLink.cs); the
                            generic decoder a pad's report descriptor makes, for a pad with no
                            decoder of its own, numbering its controls as WebHID's does
                            (Generic.cs), and the choice between them (Decoders.cs);
                            what an output report is given and
                            which parts it sets (Output.cs), and the writes waiting for a pad, with
                            what turns its trigger effects off (OutputWrites.cs); and HidPad,
                            which turns a pad's raw reports into its input, touch, motion, battery
                            and player lights included, and hands a Switch Pro Controller's to its
                            link; how the session reaches a pad's motors, lights and triggers, the
                            rumble and tone commands' limits and when rumble stops (PadOutput.cs);
                            the tone a DualSense's audio plays on its actuators, as samples
                            (ToneWave.cs); the report that sets an Xbox pad's four motors, its
                            trigger motors among them, and which pads have them (XboxTriggers.cs),
                            and the press that pairs a pad's XInput slot with the HID interface
                            they are written through (PressPairing.cs); the thinning of axis, touch
                            and motion rows on output;
                            the keyboard's keys, controls and declaration, and the capture it is
                            read through (Keyboard.cs), with Raw Input's scan codes for its keys
                            (ScanCodes.cs); later the ring buffers
  Engine.Windows/           the Windows backends: XInput, HID for the pads Engine.Core
                            decodes, by their own decoders or by the generic one, from the items
                            of their descriptors it rebuilds from what Windows gives
                            (HidItems.cs), each also writing to its pads (XInput rumble alone), a
                            Switch Pro Controller through its link, an Xbox pad's four motors
                            through the HID interface Windows gives it, which it reads for the
                            press that pairs it and writes on a thread of its own
                            (TriggerInterface.cs), a DualSense's tones over USB through its
                            audio, which WASAPI plays on a thread of its own (PadAudio.cs, with its
                            COM interop in AudioNative.cs), and a Switch 2 Pro Controller's setup
                            through WinUSB on its second interface, on a thread of its own
                            (Switch2Usb.cs, with its interop in WinUsbNative.cs); and Raw Input for
                            the keyboard while capture is on
  Engine.Cli/               the program itself, padengine.exe: a thin front end over the core
  Engine.Tests/             MSTest tests, which also read shared/protocol/ and the captures in
                            shared/fixtures/hid/
```

SDL3 comes in as a library inside the engine, to find and identify controllers, beside its own
readers that timestamp every report.

## `shared/`: files more than one project uses

```
shared/
  brand/                    the logo and the name: logo.svg, square so icons can be made from
                            it, the pad with a lens over its buttons, filled from the accent to
                            the violet in colours between the modes; logo-16.svg, the plain pad
                            for 16 pixels, where the lens cannot be read; name.svg, "padbench"
                            in padbench's own one-stroke letters, "bench" stepping from cyan to
                            violet, its box as tall as the logo's so the two side by side make
                            the lockup
  protocol/                 sample lines of the engine's protocol, which the TypeScript, C# and
                            host tests read in place; its README says what each folder holds
  fixtures/hid/             reports captured from real pads with the guided capture, one folder
                            per pad and bus, which the decoders are tested against in place, and
                            beside them the reports that write to a DualSense and a DualShock 4,
                            which WebHID and the engine must build byte for byte, the one the
                            engine writes to an Xbox pad's four motors, samples of Sony's trigger
                            effects, the Switch Pro Controller's reports built from its
                            layout and the pads its handshake is played against, and the
                            requests that set a Switch 2 Pro Controller up, with the pads its
                            setup is played against; its README gives the files' form and what
                            a decoder must give
```

## Formatting

Each part formats itself, with its own tool and settings:

| Part | Formatter | Command |
|---|---|---|
| `web/` | Prettier, with its Svelte plugin | `just format` |
| `worker/` | Prettier | `just worker-format` |
| `desktop/` | rustfmt | `just host-format` |
| `engine/` | `dotnet format`, following `.editorconfig`; `build.cs`, outside any project, gets the whitespace rules | `just engine-format` |

`just verify` checks all four without changing anything.

## The root: shared by everything

| File | Does |
|---|---|
| `justfile` | Every command (`just dev`, `just app`, `just verify`, ...), each running a part's own tool in that part's folder. `just` on its own lists them |
| `.editorconfig`, `.gitattributes`, `.gitignore` | Editor settings, LF line endings everywhere, what git ignores |
| `README.md`, `LICENSE` | What padbench is, and the MIT licence |
| `CLAUDE.md` | The working rules Claude reads at the start of every session here: commands, how the repository is kept, commits |
| `.github/workflows/` | `release-web.yml`, the workflow that releases the website from the Actions tab: the website's and the Worker's checks, the version, the deploy, the tag and the GitHub release with its notes (see the plan's Releases) |
| `.github/pull_request_template.md` | The sections a pull request's description has: why, what changes, the checks run, and what is not done or confirmed yet |
| `.claude/` | Claude Code's settings (`settings.json`), and the hook a cloud session runs as it starts (`hooks/session-start.sh`): it installs just, the website's and the Worker's dependencies, and the Chromium build Playwright looks for. Everything else Claude Code keeps here is ignored |

## Planned

| Coming | What | When |
|---|---|---|
| `shared/fixtures/recordings/` | Recordings of real pads through each source, made with Record, beside `hid/`, with a README saying what each one holds | Milestone 5, once they are recorded |

## Where does it go?

| Adding | Goes in |
|---|---|
| A page | `web/src/routes/`, with its title and description through `PageHead.svelte`, and in the table at the top of `web/tests/head.test.ts` |
| A component | `web/src/lib/ui/` |
| A Help article or question, or a change to what Help says | `web/src/lib/help/content/` and `web/messages/help/`: an article's component in `content/articles/`, named after its id, its entry in `content/tree.ts`, and its words in the messages, named after it too; Help's code and the tests stay as they are |
| A "?" beside something the tester shows | What it asks and says, and the part of Help it opens, in `web/src/lib/help/content/explain.ts`, its words in `web/messages/help/` as `help_explain_…`; the "?" itself, `Explain.svelte`, where it stands in `web/src/lib/ui/`, once in its view |
| A controller drawing, or a change to one | `web/src/lib/ui/pad/`, with its controls listed in `layouts.ts`; then `just link-preview` if it is the pad with Xbox labels |
| A colour, or anything else every component shares | A token in `web/src/lib/styles/tokens.css`, mixed from the seeds; components use only the meaning tokens |
| A change to the logo or the name | `shared/brand/`, then `just icons` and `just link-preview` |
| A string anyone can read | `web/messages/en.json`, used through Paraglide's `m.` functions; then its translation in each language's file, as `zh-Hans.json`, with the language's glossary, and `just translated <language>` |
| A language | Its code in `web/project.inlang/settings.json` and in `web/static/language.js`'s list; its messages, `web/messages/<language>.json` and `help/<language>.json`, translated from its glossary, `<language>.glossary.md`, and recorded with `just translated <language>`; once Help's messages are all translated, the language in `HELP_LANGUAGES` in `web/src/lib/languages.ts`, and in `UNREVIEWED` there until a native speaker has reviewed it; its name in `web/tests/translated.test.ts`, `head.test.ts` and `languages.test.ts`; its link preview, with `just link-preview`; and, for a script the typefaces lack, its fonts in `web/src/lib/styles/tokens.css` |
| A game in Games | Its game and readings in `web/src/lib/model/`, its state in `web/src/lib/input/`, fed by the controllers store, and its dialog in `web/src/lib/ui/dialogs/`, joining the games in `Dialogs.svelte`; one drawn on a canvas on the groundwork every game shares in `web/src/lib/ui/games/`, a 3D one on the 3D games' own in `web/src/lib/ui/games/3d/` |
| A way of reading controllers in the browser | `web/src/lib/input/` |
| A controller's WebHID report decoder | `web/src/lib/input/hid/`, one file per model, listed in `decoders.ts` |
| Drift, layout or controller-model logic | `web/src/lib/model/` |
| A pad padbench should recognise, or its spec sheet | Its record in `web/models/`, then `just models` |
| A correction to a name, maker or layout from SDL's lists, SDL_GameControllerDB or usb.ids, or a copied id | The override file in `web/models/`, then `just models` |
| A controller backend in the app | `engine/Engine.Windows/` (Mac and Linux later beside it) |
| A message between engine and page | `web/src/lib/input/contract.ts` first, then `engine/Engine.Core/`, with a sample in `shared/protocol/` |
| Window, tray or host behaviour | `desktop/src/` |
| Something more than one project uses | `shared/` if no project owns it, otherwise the project that does; a just recipe writes each project's copy (see What the projects share) |
| Test data both the TypeScript and the C# tests read | `shared/protocol/` for engine messages and commands, `shared/fixtures/hid/` for HID captures |
| A recording of a pad, for the tests | `shared/fixtures/recordings/`, with a line in its README |
| A command | A recipe in the root `justfile`, running a part's own tool; anything longer is a program in the part it serves, like `engine/build.cs` |
| A decision or change of plan | `docs/plan.md` |
| What was measured for an open decision, kept for when it is made | A page of its own in `docs/`, which the decision in `docs/plan.md` links to |

## Generated, never committed

`web/node_modules/`, `web/.svelte-kit/`, `web/build/`, `web/src/lib/paraglide/`,
`worker/node_modules/`, `worker/.wrangler/`,
`desktop/target/`, `desktop/binaries/`, `desktop/gen/`, `desktop/permissions/autogenerated/`,
`engine/*/bin/` and `obj/`, `dist/`, where `just version-web` writes the release notes, and test
output (`TestResults/`, `test-results/`, `playwright-report/`). Every one of them is rebuilt by a
command; deleting any is safe.

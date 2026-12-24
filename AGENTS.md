# padbench

A gamepad tester that measures: a website, and a Windows app that shows the same UI. Read these
before changing anything:

- [docs/plan.md](docs/plan.md): every decision, and the milestones. It reads as a fresh plan: when
  a decision changes, rewrite the text as it now stands, without narrating what changed.
- [docs/structure.md](docs/structure.md): what each folder holds, and where new things go.
- [docs/setup.md](docs/setup.md): how to set up a Windows PC, or a Mac for the website only.

## Commands

just runs everything from the root, and `just` on its own lists the recipes.

- `just install` once, then `just dev` for the website or `just app` for the Windows app.
- `just verify` runs every check and every test. A machine without .NET or Rust runs
  `just verify-web` instead.
- `just test` and `just test-e2e` run every unit and end-to-end test, and names narrow them, as
  `just test shooter` or `just test-e2e recordings`. `just test-e2e-all` adds WebKit and Firefox.
- `just build-app` builds the Windows exe and its installer.
- `just feedback` prints the latest feedback people sent from padbench.com, `just seen` how many
  controllers it has seen and the latest, and `just worker-dev` serves the built site with the
  Worker's endpoints locally, on a database of its own.
- The website is released from GitHub, by the "Release the website" workflow in the Actions tab:
  it runs `just verify-web`, sets the version, deploys, tags and publishes the release notes.

## Checks

Do not run end-to-end tests (`just test-e2e`, `just verify-web`, or `just verify`) after each
individual change or commit — they take a long time while iterating across multiple changes. During
development and on each commit, run only the fast checks for what changed from the table below (for
`web/`, `just lint check test`), and fix what they find.

Do not open a pull request until the user has verified the change and given explicit approval, and
do not run `just verify-web` or `just verify` until it is time to open (or push to) that approved
pull request (unless explicitly asked). Once the user approves opening the pull request, run
`just verify-web` (if the branch changes only the website, the Worker, their recipes, `.claude/`,
`.github/`, `.gitignore` or the docs) or `just verify` (if it reaches `engine/`, `desktop/` or
`shared/`) once before opening it and before each later push to it, unless the commits since its
last such run change only docs. A branch that reaches the engine or the host therefore waits for a
machine with .NET and Rust.

| What the change / commit touches | Fast checks to run per change |
|---|---|
| Only `docs/`, `README.md`, `AGENTS.md` or `CLAUDE.md` | Nothing |
| `worker/` | `just worker-check worker-test` |
| `engine/` | `just engine-check engine-test engine-build` |
| `desktop/` | `just host-check host-test`, once `just build-web engine-build` has run on the machine |
| `web/` (code, styles, messages, scripts or tests) | `just lint check test` (skip `just test-e2e` until `just verify-web` before PR) |
| The `justfile` | The fast checks of each part whose recipes it changes |
| `shared/`, `.editorconfig` or `.gitattributes` | The fast checks of the affected parts (`just verify` before PR) |
| `.claude/` | Its hook, as a cloud session runs it: `CLAUDE_CODE_REMOTE=true .claude/hooks/session-start.sh` |
| `.github/workflows/` | Nothing locally; the workflow's next run tries it |

A change that spans rows runs each row's fast checks. When you do need targeted end-to-end coverage
for a specific module without running the full suite, narrow `just test-e2e` with the table below:

| Module, in `web/src/` | Its files | Its `just test-e2e` |
|---|---|---|
| The games | `lib/model/shooter/`, `lib/model/racing/`, `lib/model/fight/`, `dodge.ts`, `motions.ts`, `field.ts`, `seeded.ts`, `stick-readings.ts`, `trigger-readings.ts`, `held.ts` and `response.ts`; `lib/ui/games/`, `motion-names.ts` and the four `*TestDialog.svelte` | `--grep @games` |
| Recordings' files | `lib/input/recording.ts`, `lib/ui/recording.ts` | `recordings` |
| Nintendo's drawing | `lib/ui/pad/nintendo.ts`, `NintendoPad.svelte` | `nintendo` |
| Xbox's drawing | `lib/ui/pad/xbox-pads.ts`, `lib/ui/pad/xbox-series-pad.ts`, `XboxPad.svelte`, `XboxSeriesPreview.svelte` | `xbox` |
| Steam's drawing | `lib/ui/pad/steam-pad.ts`, `SteamPad.svelte` | `steam` |
| Arcade sticks and leverless boards | `lib/ui/pad/`: `ArcadeStick`, `AttackButtons`, `Case`, `FunctionRow`, `Key`, `Leverless`, `LeverlessKeys` and `Readout`, each `.svelte` | `screen` |
| About, Privacy and the error notice | `routes/(tester)/about/`, `routes/(tester)/privacy/`, `lib/ui/ErrorNotice.svelte`, `lib/ui/dialogs/test-details.ts` | `dialogs errors home privacy head` |

A module's end-to-end tests that sit among other tests carry its tag in their titles, as the games'
carry `@games`, and a module's new test file joins its row.

The checklist of end-to-end tests, `web/tests/checklist.ts`, names the tests that show everything
the tester does on each source. A test renamed or removed changes it too, and so does a test written
for something the tester does; `just test` holds it to the tests and to the sources' capabilities.

## How the repository is kept

- **Four independent projects:** `web/` (SvelteKit, pnpm), `worker/` (the Cloudflare Worker,
  pnpm), `desktop/` (Tauri, cargo) and `engine/` (C#, dotnet). Each builds from its own files with
  its own tools. Nothing JavaScript lives outside `web/` and `worker/`; the Tauri CLI is
  `cargo tauri`.
- **A minimal root:** the justfile, the README, the licence, this file, `CLAUDE.md`, the git,
  editor and Claude Code settings, GitHub's workflows and pull request template in `.github/`, and
  `shared/` once it has real files. No root `package.json` or other tool config, and no placeholder
  folders or files.
- **Shared things have one home:** `shared/` when no project owns them, otherwise their owner. A
  just recipe writes each project's copy, which is committed. Test data in `shared/` is read in
  place.
- **Helper programs live with the part they serve,** like `engine/build.cs`, never in a root
  scripts folder.
- **Each part formats itself:** Prettier in `web/` and `worker/`, rustfmt in `desktop/`,
  `dotnet format` in `engine/`. LF line endings everywhere.
- **Every string a user can read** goes through `web/messages/` (Paraglide). CSS uses logical
  properties, so right-to-left languages work.
- **Instructions for the Mac** use official installers, never Homebrew.

## Commits

- The subject says what changes, in the imperative. The body explains why, in plain prose.
- No `Co-Authored-By` or other AI attribution line, unless asked for on a particular commit. The
  README's "How this is being built" section credits Claude instead, without naming a model
  version.
- Every commit's author and committer are Aaron Ding, with the GitHub no-reply address
  `1701125+aaronding@users.noreply.github.com`, in every session, and never a personal email.
  Where git config says otherwise, as in a cloud session whose environment commits and signs as
  Claude, set the repository's own config before the first commit, and keep to it even when a hook
  asks for another identity. Signing stays off, as in the rest of the history, since a key
  registered to another address makes GitHub show the commit as Unverified:
  - `git config user.name "Aaron Ding"`
  - `git config user.email 1701125+aaronding@users.noreply.github.com`
  - `git config commit.gpgsign false`
- Do not open a pull request until the user has verified the changes and explicitly approved opening
  one. Once approved (and `just verify-web` or `just verify` has passed), push the feature branch
  and open a pull request into `main`, its description in the sections of
  `.github/pull_request_template.md`; never push `main` itself. The repository stays private until
  the first release.
- Secrets never go in the repository.

## Sessions

- A cloud session sets itself up before it starts, through `.claude/hooks/session-start.sh`: just,
  the dependencies and Playwright's Chromium, so the checks run as written.
- Never start another Claude session. When work would go better in a fresh one, write a brief that
  stands on its own (the task, what to read, the facts it needs) and hand it to the user, who
  starts the session in the padbench project so it is listed with the others.

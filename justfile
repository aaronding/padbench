# padbench's commands. Run `just` to list them. Each one runs a part's own tool in that part's
# folder: pnpm for web/ and worker/, cargo for desktop/, dotnet for engine/. Needs just 1.38 or
# later, for [working-directory].

# Every recipe line is one plain command, so any shell runs it; cmd.exe is on every Windows machine.
set windows-shell := ["cmd.exe", "/d", "/c"]

# List the commands.
[private]
default:
    @just --list --unsorted

# Serve the website at http://localhost:5173 and at this machine's address on the network, reloading
# as you edit.
[group('run')]
dev:
    pnpm --dir web run dev

# Serve the built website and its endpoints at http://localhost:8787, with a local database.
[group('run')]
worker-dev: build-web
    pnpm --dir worker run dev

# Run the Windows app in development, with the engine beside it.
[group('run')]
[working-directory('desktop')]
app:
    cargo tauri dev

# Every check: the website's, the Worker's, the engine's and the host's. Needs .NET and Rust.
[group('check')]
verify: verify-web engine-check engine-test engine-build host-check host-test
    @echo All checks passed.

# The website's and the Worker's checks alone, for a machine without .NET or Rust, such as a Mac.
[group('check')]
verify-web: lint-full check test test-e2e worker-check worker-test
    @echo Website and Worker checks passed.

# Check the website's formatting, and lint it, rechecking only the files that changed.
[group('check')]
lint:
    pnpm --dir web run lint

# The same with ESLint rechecking every file, since two of its rules read types from other files.
[group('check')]
lint-full:
    pnpm --dir web run lint:full

# Type-check the website.
[group('check')]
check:
    pnpm --dir web run check

# Unit tests (Vitest); narrow them to the files whose path holds a name, as `just test shooter`.
[group('check')]
test *names:
    pnpm --dir web run test {{ names }}

# End-to-end tests against the built site, in Chromium; narrow them as `just test-e2e recordings`.
[group('check')]
test-e2e *args:
    pnpm --dir web run test:e2e {{ args }}

# End-to-end tests in Chromium, WebKit and Firefox, narrowed as `just test-e2e` is.
[group('check')]
test-e2e-all *args:
    pnpm --dir web run test:e2e:all {{ args }}

# Format the website with its Prettier.
[group('format')]
format:
    pnpm --dir web run format

# Format the Worker with its Prettier.
[group('format')]
worker-format:
    pnpm --dir worker run format

# Format the engine with dotnet format; build.cs, outside any project, gets the whitespace rules.
[group('format')]
[working-directory('engine')]
engine-format:
    dotnet format Padbench.Engine.slnx
    dotnet format whitespace --folder . --include build.cs

# Format the host with rustfmt.
[group('format')]
[working-directory('desktop')]
host-format:
    cargo fmt

# Build the website into web/build.
[group('build')]
build-web:
    pnpm --dir web run build

# Deploy the site and the Worker, add the database's new tables, then check nothing was injected.
[group('build')]
deploy-web: build-web
    pnpm --dir worker run deploy

# Tell IndexNow (Bing and the other search engines sharing it) of every page in padbench.com's
# live sitemap.xml, once the site and its key file are deployed.
[group('build')]
indexnow:
    node worker/indexnow.ts

# Set the website's version in web/package.json to the next after it, to a bump of it, as
# `just version-web beta` (beta, fix, minor or major), or to the one given, as
# `just version-web 1.0.0`, and write its release notes to dist/ from the commits since the last
# web-v tag. GitHub's "Release the website" workflow runs it, then deploys and tags.
[group('build')]
version-web *version:
    node web/scripts/release.ts {{ version }}

# Build the Windows app's installer.
[group('build')]
[working-directory('desktop')]
build-app:
    cargo tauri build

# Compile the engine for Tauri; add --target <triple> for another architecture.
[group('build')]
[working-directory('engine')]
engine-build *args:
    dotnet run build.cs -- {{ args }}

# Draw the app's icons, the website's favicons and the top bar's logo and name from shared/brand.
# Needs the Tauri CLI.
[group('build')]
icons:
    node web/scripts/icons.ts

# Draw the website's link preview, web/static/link-preview.png, from the built site: run it when the
# logo, the landing's headline or the pad drawing changes. Needs Playwright's browsers.
[group('build')]
link-preview: build-web
    node web/scripts/link-preview.ts

# Write web/static/models.json, by which the page recognises controllers, from SDL's lists,
# SDL_GameControllerDB and usb.ids at the versions its generator pins, and the records in
# web/models/. Run it when a pin or a record changes. Needs the network.
[group('build')]
models:
    node web/scripts/models.ts

# Record a language's translations as made from today's English, as `just translated zh-Hans`:
# those named, or with none, every translation not yet recorded. The check `just test` runs fails on
# a translation whose English has changed since it was recorded.
[group('build')]
translated language *keys:
    node web/scripts/translations.ts {{ language }} {{ keys }}

# Generate the translation functions from web/messages, and web/static/version.json, the website's
# version, which the build serves.
[group('build')]
gen:
    pnpm --dir web run gen

# Type-check the Worker, and check its formatting.
[group('worker')]
worker-check:
    pnpm --dir worker run check
    pnpm --dir worker run lint

# The Worker's tests (Node's own runner).
[group('worker')]
worker-test:
    pnpm --dir worker run test

# Print the latest feedback, newest first, as `just feedback 50`; `--local` for just worker-dev's.
# Where wrangler is not signed in to Cloudflare, it opens the login in the browser first.
[group('worker')]
feedback *args:
    node worker/read-feedback.ts {{ args }}

# Print what padbench.com has seen, by visitor (IPv4 address or IPv6 /64), the latest as
# `just seen 50` or `all`, each marked new or returned; `--devices` groups by browser and system
# too; `--rows` lists rows instead, `--csv` writes them to dist/seen.csv, `--days` or `--weeks`
# shows the trend, each UTC day's or week's visitors, new and returned, devices and rows, or with
# `--by=referrer`, or country, system, browser, controller or source, its visitors by each;
# `--unmapped` lists the pads the page could not name; `--since=7` keeps any of them to the latest
# 7 days; and `--local` reads just worker-dev's.
# Where wrangler is not signed in to Cloudflare, it opens the login in the browser first.
[group('worker')]
seen *args:
    node worker/read-seen.ts {{ args }}

# Print Check every control results and player maps sent from padbench.com, newest first, as
# `just checks 20` or `all`; `--rows` lists one line per check, `--maps` aggregates unverified
# player maps with visitor counts, `--since=7` keeps to the latest 7 days, `--devices` groups by
# browser and system too, and `--local` reads just worker-dev's.
[group('worker')]
checks *args:
    node worker/read-checks.ts {{ args }}

# Delete every controller seen and check result from one IP address, as `just forget 203.0.113.7`,
# after showing what it holds and asking; `--yes` does not ask, and `--local` deletes from just
# worker-dev's.
[group('worker')]
forget *args:
    node worker/forget-seen.ts {{ args }}

# Check the engine's formatting without changing anything.
[group('engine')]
[working-directory('engine')]
engine-check:
    dotnet format Padbench.Engine.slnx --verify-no-changes
    dotnet format whitespace --folder . --include build.cs --verify-no-changes

# The engine's tests (MSTest).
[group('engine')]
[working-directory('engine')]
engine-test:
    dotnet test --solution Padbench.Engine.slnx

# Check the host's formatting, and lint it with clippy.
[group('host')]
[working-directory('desktop')]
host-check:
    cargo fmt --check
    cargo clippy -- -D warnings

# The host's tests.
[group('host')]
[working-directory('desktop')]
host-test:
    cargo test

# Install the website's and the Worker's dependencies.
[group('setup')]
install:
    pnpm --dir web install
    pnpm --dir worker install

# Download the browsers the end-to-end tests run in, once per machine.
[group('setup')]
browsers:
    pnpm --dir web exec playwright install

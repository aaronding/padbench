# padbench's commands. Run `just` to list them. Each one runs a part's own tool in that part's
# folder: pnpm for web/ and worker/, cargo for desktop/, dotnet for engine/. Needs just 1.38 or
# later, for [working-directory].

# Every recipe line is one plain command, so any shell runs it; cmd.exe is on every Windows machine.
set windows-shell := ["cmd.exe", "/d", "/c"]

# List the commands.
[private]
default:
    @just --list --unsorted

# Serve the website at http://localhost:5173, reloading as you edit.
[group('run')]
dev:
    pnpm --dir web run dev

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
verify-web: lint check test test-e2e worker-check
    @echo Website and Worker checks passed.

# Check the website's formatting, and lint it.
[group('check')]
lint:
    pnpm --dir web run lint

# Type-check the website.
[group('check')]
check:
    pnpm --dir web run check

# Unit tests (Vitest).
[group('check')]
test:
    pnpm --dir web run test

# End-to-end tests against the built site, in Chromium.
[group('check')]
test-e2e:
    pnpm --dir web run test:e2e

# End-to-end tests in Chromium, WebKit and Firefox.
[group('check')]
test-e2e-all:
    pnpm --dir web run test:e2e:all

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

# Deploy the website to padbench.com with wrangler, then check nothing was injected into it.
[group('build')]
deploy-web: build-web
    pnpm --dir worker run deploy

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

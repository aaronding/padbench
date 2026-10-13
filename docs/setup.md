# Setting up a development machine

padbench is developed mainly on Windows, where both the website and the Windows app are built. A Mac
works too, for the website only. See [plan.md](plan.md), Development machines.

| | Windows | macOS |
|---|---|---|
| Website (`just dev`, tests, `just build-web`) | Yes | Yes |
| Windows app (`just app`, `just build-app`) | Yes | No |
| Tools needed | git, Node, pnpm, just, .NET 10 SDK, Rust, the Tauri CLI, Visual Studio Build Tools | git, Node, pnpm, just |

## Windows

Run these in PowerShell or Windows Terminal. Each installer may ask for permission to make changes.

### 1. The Visual Studio Build Tools, first

Rust and the C# engine both link with Microsoft's C++ toolchain, and Rust's installer looks for it,
so it goes in before Rust. This installs the "Desktop development with C++" workload plus the
ARM64 compilers, which the ARM64 build of the app needs:

```powershell
winget install --id Microsoft.VisualStudio.BuildTools -e --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended --add Microsoft.VisualStudio.Component.VC.Tools.ARM64"
```

It is a large download and takes a while. To add or change parts later, open the Visual Studio
Installer from the Start menu and choose **Modify** on Build Tools.

### 2. Everything else

```powershell
winget install --id Git.Git -e
```

```powershell
winget install --id OpenJS.NodeJS.LTS -e
```

```powershell
winget install --id pnpm.pnpm -e
```

```powershell
winget install --id Casey.Just -e
```

```powershell
winget install --id Microsoft.DotNet.SDK.10 -e
```

```powershell
winget install --id Rustlang.Rustup -e
```

Then **open a new terminal**, so the new tools are on `PATH`. Make sure Rust's stable toolchain is
the default (the installer usually does this already; running it again is harmless), and add the
ARM64 target:

```powershell
rustup default stable
```

```powershell
rustup target add aarch64-pc-windows-msvc
```

### 3. The Tauri CLI

The app is run and built with Tauri's command-line tool, which cargo installs as `cargo tauri`.
This compiles it, which takes a few minutes, once per machine:

```powershell
cargo install tauri-cli --version 2.11.5 --locked
```

### 4. Check

```powershell
git --version; node --version; pnpm --version; just --version; dotnet --list-sdks; rustc --version; cargo tauri --version
```

Node must be 22.18 or later, pnpm 12 or later, just 1.38 or later, `dotnet --list-sdks` must list
a 10.0 SDK, and the Tauri CLI must be 2.11.5. Nothing in the repository checks the versions of
Node, pnpm or the Tauri CLI, so check them here. To check the C++ tools and the ARM64 compilers:

```powershell
& "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -products * -requires Microsoft.VisualStudio.Component.VC.Tools.ARM64 -property displayName
```

It prints the Build Tools' name if both are installed, and nothing if not.

### WebView2

The Windows app shows its UI in Microsoft's WebView2, which Windows 11 already has and Windows 10
gets through Windows Update. Nothing to install on a current machine.

## macOS

Only the website runs here.

1. **Apple's command line tools,** which include git:

   ```bash
   xcode-select --install
   ```

2. **Node:** the LTS macOS installer (`.pkg`) from <https://nodejs.org/en/download>.

3. **pnpm,** with its own installer script, which puts it in your home folder and adds it to your
   shell's `PATH`:

   ```bash
   curl -fsSL https://get.pnpm.io/install.sh | sh -
   ```

   Then open a new terminal.

4. **just,** the command runner, with its own installer script, which puts the program in `~/bin`:

   ```bash
   mkdir -p ~/bin
   ```

   ```bash
   curl --proto '=https' --tlsv1.2 -sSf https://just.systems/install.sh | bash -s -- --to ~/bin
   ```

   Then add `~/bin` to the `PATH` of zsh, the Mac's shell, and open a new terminal:

   ```bash
   echo 'export PATH="$HOME/bin:$PATH"' >> ~/.zshrc
   ```

5. **Check:**

   ```bash
   git --version; node --version; pnpm --version; just --version
   ```

   Node must be 22.18 or later, pnpm 12 or later, and just 1.38 or later. Nothing in the
   repository checks Node's or pnpm's version, so check them here.

.NET, Rust, the Tauri CLI and the Build Tools are not needed on a Mac. It checks its work with
`just verify-web`, the website's and the Worker's half of `just verify`.

## Both

- **Line endings** are LF everywhere, enforced by `.gitattributes` whatever git's `core.autocrlf`
  says, so there is nothing to configure.
- **Editors:** any editor that reads `.editorconfig` gets the indent and line-ending rules. VS Code
  needs the EditorConfig and Svelte extensions; Visual Studio, Rider and WebStorm read it as is.

## Getting the code and running it

```bash
git clone https://github.com/aaronding/padbench.git
```

```bash
cd padbench
```

```bash
just install
```

That installs the website's and the Worker's dependencies with pnpm. Then:

```bash
just browsers
```

That downloads the browsers the end-to-end tests run in, once per machine.

Then, on either machine, the website:

```bash
just dev
```

It serves the page at <http://localhost:5173/>, and reloads as you edit. It serves it at this
machine's address on the network too, which it prints as Network, so a phone or another computer on
the same network can open it. A browser takes that address as not secure, since it is not https, so
WebHID is missing there; try a pad at `localhost`.

On Windows, the app, which shows the same page in its own window with the engine running beside
it:

```bash
just app
```

The first run compiles the Rust host and the C# engine, which takes a few minutes; later runs take
seconds. To build the app itself, in release mode:

```bash
just build-app
```

It writes the app to `desktop/target/release/padbench.exe`, with the engine beside it as
`padengine.exe`, and a per-user installer to `desktop/target/release/bundle/nsis/`. The exe runs on
its own, with the pages built in, as long as the engine stays beside it. The first build compiles
the host in release mode and downloads Tauri's NSIS tools, which takes a few minutes.

To run every check, as CI will:

```bash
just verify
```

On the Mac, which has no .NET or Rust, run the website's and the Worker's checks instead:

```bash
just verify-web
```

`just` on its own lists every command, and [plan.md](plan.md) describes them under Tooling.

## Reading feedback

What people send from the Feedback dialog is kept in padbench.com's database at Cloudflare, and
`just feedback` prints it:

```bash
just feedback
```

It prints the latest 10 messages, newest first, each with the test details when they were
included; `just feedback 50` prints 50.

It reads the database through wrangler, which has to be signed in to the Cloudflare account, once
on each machine. Where it is not, `just feedback` runs wrangler's login itself: it opens the browser
to let wrangler into the account, and asks again once you have allowed it. wrangler stays signed in
from then on. To sign in beforehand, run the login on its own:

```bash
pnpm --dir worker exec wrangler login
```

wrangler is the Worker's own dependency, so run that as written, from the repository's root, or as
`pnpm exec wrangler login` inside `worker/`; a plain `pnpm exec wrangler login` at the root finds
no wrangler. With `CLOUDFLARE_API_TOKEN` set, wrangler reads as that token's account and never asks
to log in.

To try the dialog and the Worker together without touching padbench.com, `just worker-dev` serves
the built site at <http://localhost:8787/> with a database of its own on the machine, which needs
no sign-in, and `just feedback --local` reads it. The first `just worker-dev` asks before it creates
that database's table: answer yes.

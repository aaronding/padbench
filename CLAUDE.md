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
- `just verify` runs every check. A machine without .NET or Rust runs `just verify-web` instead.
- `just build-app` builds the Windows exe and its installer.

Run `just verify`, or `just verify-web` on the Mac, before every commit, and fix what it finds.

## How the repository is kept

- **Four independent projects:** `web/` (SvelteKit, pnpm), `worker/` (the Cloudflare Worker,
  pnpm), `desktop/` (Tauri, cargo) and `engine/` (C#, dotnet). Each builds from its own files with
  its own tools. Nothing JavaScript lives outside `web/` and `worker/`; the Tauri CLI is
  `cargo tauri`.
- **A minimal root:** the justfile, the README, the licence, this file, the git and editor
  settings, and `shared/` once it has real files. No root `package.json` or other tool config, and
  no placeholder folders or files.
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
- Push feature branches whenever useful, and open a pull request into `main` once a branch is
  ready; never push `main` itself. The repository stays private
  until the first release.
- Secrets never go in the repository.

## Sessions

- Never start another Claude session. When work would go better in a fresh one, write a brief that
  stands on its own (the task, what to read, the facts it needs) and hand it to the user, who
  starts the session in the padbench project so it is listed with the others.

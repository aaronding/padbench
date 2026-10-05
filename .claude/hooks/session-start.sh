#!/bin/bash
# Sets up a Claude Code cloud session so the checks in CLAUDE.md run as they do on the developer's
# machines (docs/plan.md, Development machines): just, the website's and the Worker's
# dependencies, and the Chromium build Playwright looks for. Only in the cloud: on the Windows PC
# and the Mac, docs/setup.md installs everything once. Safe to run again: each step skips what is
# already there.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}"

# just, at a pinned version checked against its release's SHA256SUMS: 1.38 or later is needed.
JUST_VERSION=1.43.0
case "$(uname -m)" in
  x86_64)
    just_target=x86_64-unknown-linux-musl
    just_sha=a1bc93654f31669fd964ea3011a5e5e9676b9b6f8adcd762606e5140632ea72d
    ;;
  aarch64)
    just_target=aarch64-unknown-linux-musl
    just_sha=4fcd8310081c32742eb984b1fdd0eee2e5d4d0f1be9629318012d42606ec9b3e
    ;;
  *)
    echo "No just build is pinned for $(uname -m)." >&2
    exit 1
    ;;
esac
bin=/usr/local/bin
if [ ! -w "$bin" ]; then
  bin="$HOME/.local/bin"
  mkdir -p "$bin"
  line="export PATH=\"$bin:\$PATH\""
  if [ -n "${CLAUDE_ENV_FILE:-}" ] && ! grep -qxF "$line" "$CLAUDE_ENV_FILE" 2>/dev/null; then
    echo "$line" >> "$CLAUDE_ENV_FILE"
  fi
fi
if [ "$("$bin/just" --version 2>/dev/null)" != "just $JUST_VERSION" ]; then
  tmp=$(mktemp -d)
  archive="just-$JUST_VERSION-$just_target.tar.gz"
  curl -fsSL -o "$tmp/$archive" \
    "https://github.com/casey/just/releases/download/$JUST_VERSION/$archive"
  echo "$just_sha  $tmp/$archive" | sha256sum -c --quiet
  tar -xzf "$tmp/$archive" -C "$tmp" just
  install -m 755 "$tmp/just" "$bin/just"
  rm -rf "$tmp"
fi

# The website's and the Worker's dependencies, as `just install` gives them on every machine.
"$bin/just" install

# The Chromium build the website's Playwright looks for. The environment's network may refuse
# Playwright's download site, so where it does, the newest headless Chromium the container already
# has stands in, linked where Playwright looks.
dry_run=$(pnpm --dir web exec playwright install --dry-run chromium-headless-shell)
location=$(printf '%s\n' "$dry_run" | sed -n 's/^ *Install location: *//p' | sed -n 1p)
expected="$location/chrome-headless-shell-linux64/chrome-headless-shell"
if [ ! -x "$expected" ] &&
  ! pnpm --dir web exec playwright install chromium-headless-shell > /dev/null 2>&1; then
  stand_in=$(ls -d "$(dirname "$location")"/chromium_headless_shell-*/chrome-linux/headless_shell \
    2>/dev/null | sort -V | tail -n 1 || true)
  if [ -z "$stand_in" ]; then
    echo "Playwright's Chromium could not be downloaded, and none is installed." >&2
    exit 1
  fi
  mkdir -p "$(dirname "$expected")"
  ln -sf "$stand_in" "$expected"
  echo "Playwright's Chromium could not be downloaded; $stand_in stands in." >&2
fi

#!/usr/bin/env bash
# Installs the plugin into OpenCode's plugin directory.
#
# The plugin runs from hard links to the source, so a change to the source is
# the change in the installed plugin: no copy step, no stale build. The links
# have to live on the same filesystem as the source, and the OpenCode config
# directory is on another one, so the links live in this project and the
# config directory points at them.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
INSTALL="$ROOT/.plugin"
CONFIG_DIR="${OPENCODE_CONFIG_DIR:-$HOME/.config/opencode}"
TARGET="$CONFIG_DIR/plugins/compact-changer"

if [[ ! -d "$CONFIG_DIR/plugins" ]]; then
  echo "No plugin directory at $CONFIG_DIR/plugins" >&2
  exit 1
fi

rm -rf "$INSTALL"
mkdir -p "$INSTALL"
cp -al "$ROOT/package.json" "$INSTALL/"
cp -al "$ROOT/src" "$INSTALL/"

# The plugin directory is a symlink: OpenCode resolves the entrypoint against
# the directory it holds, and a symlink that points outside it is refused.
ln -sfn "$INSTALL" "$TARGET"

echo "Installed $TARGET -> $INSTALL"

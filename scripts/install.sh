#!/usr/bin/env bash
# Installs the plugin into OpenCode's plugin directory.
#
# The plugin is copied there as real files, not a symlink: a symlink that points
# outside the plugin directory is refused by OpenCode's plugin loader, and a
# symlink into this project would break the moment the project moves.
#
# A hard link is used when the source and the config directory share a
# filesystem, because then an edit to the source is the edit in the installed
# plugin. Across filesystems that is impossible, so a plain copy is made
# instead: run this script again after changing the source.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG_DIR="${OPENCODE_CONFIG_DIR:-$HOME/.config/opencode}"
TARGET="$CONFIG_DIR/plugins/compact-changer"

if [[ ! -d "$CONFIG_DIR/plugins" ]]; then
  echo "No plugin directory at $CONFIG_DIR/plugins" >&2
  exit 1
fi

# Clear the old install, keeping the directory itself.
if [[ -d "$TARGET" && ! -L "$TARGET" ]]; then
  find "$TARGET" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
else
  rm -f "$TARGET"
fi
mkdir -p "$TARGET"

if [[ "$(stat -c '%d' "$ROOT")" == "$(stat -c '%d' "$TARGET")" ]]; then
  cp -al "$ROOT/package.json" "$ROOT/server.ts" "$ROOT/tui.ts" "$TARGET/"
  cp -al "$ROOT/src" "$TARGET/"
  echo "Installed $TARGET (hard links to the source)"
else
  cp -r "$ROOT/package.json" "$ROOT/server.ts" "$ROOT/tui.ts" "$TARGET/"
  cp -r "$ROOT/src" "$TARGET/"
  echo "Installed $TARGET (copy; run this script again after changing the source)"
fi

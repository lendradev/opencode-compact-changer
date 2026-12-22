# OpenCode Compact Changer

Set when OpenCode compacts the conversation, from the TUI.

OpenCode compacts a conversation when the prompt reaches the model's window minus what
it keeps free: `W - max(15% of W, 16k)`. This plugin gives that point a command:

```
/compact-size
```

Open the picker, choose a size, and the conversation is compacted at that size. The choice
holds for the session that picked it and for the sessions after it, the way an
auto-compaction setting persists.

## Install

```bash
git clone https://github.com/lendradev/opencode-compact-changer
cd opencode-compact-changer
bash scripts/install.sh
```

The install script copies the plugin into `~/.config/opencode/plugins/compact-changer` as
real files, not a symlink. OpenCode's plugin loader refuses an entrypoint that sits outside
the plugin directory, and a symlink into a checkout breaks when the checkout moves.

When the project and the config directory share a filesystem the script hard-links instead,
so an edit to the source is the edit in the installed plugin. Across filesystems a hard link
is impossible, so it copies: run the script again after changing the source.

Requires OpenCode 2.6 or newer.

## How it works

OpenCode has no per-model compaction setting. `compaction.buffer` is global, and it
applies to every model at once.

The window a model may use, on the other hand, is per model:
`providers.<id>.models.<mid>.limit.context`. The compaction point follows from that
window, so the plugin writes the window that puts the point where the chosen size is.

For a size of 500,000 tokens the window written is 588,235, because a window of that size
keeps 88,235 tokens free:

```
500,000 = 588,235 - max(15% of 588,235, 16,000)
```

A model whose own window is already below the chosen size keeps its own window. Its
compaction point cannot be raised past the window it has, so OpenCode's own point stays in
force for it.

## What it changes

The `limit.context` of every model the config declares, in
`~/.config/opencode/opencode.json`:

```json
{
  "providers": {
    "devcode": {
      "models": {
        "claude-opus-5-5": {
          "limit": { "context": 588235, "output": 128000 }
        }
      }
    }
  }
}
```

The global `compaction.buffer` is removed, because it would override the windows of every
model at once.

The plugin writes that file directly, because OpenCode's config API cannot write the
`limit` of a model. The write is atomic (temp file, then rename), and OpenCode's own
config watcher reloads it, so the change takes effect without a restart.

## Usage

| Command | What it does |
|---|---|
| `/compact-size` | Open the size picker |
| `/change-compact` | Same command, older name |

The picker offers 100,000 to 1,000,000 tokens in steps of 100,000, a custom value, and a
reset that puts OpenCode's own windows back.

## How the memory works

The chosen size goes into the config, so it holds for every model. On top of that the
plugin keeps a small file, `compact-changer-sessions.json` next to the OpenCode config,
that records which session chose what. When a session becomes the one in use, the plugin
puts that session's size back in force.

## Development

```bash
bun install
bun test          # unit tests
bun run typecheck # tsc --noEmit
```

`src/tui.ts` is the command, `src/server.ts` re-applies a session's size, `src/settings.ts`
reads and writes the config, `src/limits.ts` holds the window arithmetic, and
`src/memory.ts` holds the per-session choices.

## License

MIT

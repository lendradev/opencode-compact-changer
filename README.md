# OpenCode Compact Changer

Set OpenCode's compaction size from the TUI, once for every model.

OpenCode compacts a conversation when the context window fills up. Where that happens is
set by `compaction.buffer` in the config: a share of the model's window (`"20%"` compacts
at 80% full) or an absolute token count. This plugin gives that setting a command:

```
/compact-size
```

Open the picker, choose a size, and it is in force for every model right away. The choice
is remembered per session, so the next session starts with the same size.

## Install

```bash
git clone https://github.com/lendradev/opencode-compact-changer
cd opencode-compact-changer
bash scripts/install.sh
```

The install script hard-links the plugin into `~/.config/opencode/plugins/compact-changer`,
so the installed plugin *is* the source: edit a file and restart OpenCode, no build step.
Because a hard link cannot cross filesystems, the links live in `.plugin/` inside this
project and the config directory points at them.

Requires OpenCode 2.6 or newer.

## What it changes

`compaction.buffer` in your global OpenCode config:

```json
{
  "compaction": {
    "buffer": "20%"
  }
}
```

The plugin writes that file directly, because OpenCode's config API cannot write the
`compaction` block. The write is atomic (temp file, then rename), and OpenCode's own
config watcher reloads it, so the change takes effect without a restart.

## Usage

| Command | What it does |
|---|---|
| `/compact-size` | Open the size picker |
| `/change-compact` | Same command, older name |

The picker offers percentage presets, token-count presets, a custom value (`"35%"` or
`"90000"`), and a reset that puts OpenCode's own default back.

## How the memory works

The chosen size goes into `compaction.buffer`, which OpenCode applies globally. On top of
that the plugin keeps a small file, `compact-changer-sessions.json` next to the OpenCode
config, that records which session chose what. When a session becomes the one in use, the
plugin puts that session's size back in force.

## Development

```bash
bun install
bun test          # unit tests
bun run typecheck # tsc --noEmit
```

`src/tui.ts` is the command, `src/server.ts` re-applies a session's size, `src/settings.ts`
reads and writes the config, and `src/memory.ts` holds the per-session choices.

## License

MIT

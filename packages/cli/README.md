# skillary

A local library for all your AI skills and instruction files.

Your machine is full of instructions you wrote for AI tools — Claude Skills in
one repo, a `CLAUDE.md` in another, `.cursorrules` in a third, a pile of
half-forgotten skills in `~/.claude/skills`. skillary finds all of it and gives
you one place to read it.

```bash
npx skillary
```

That scans your machine and opens a local web UI. Nothing is uploaded, nothing
is written, nothing is installed.

## What it finds

| Format            | Where                                                          |
| ----------------- | -------------------------------------------------------------- |
| Claude Skills     | `SKILL.md` under any `.claude/skills/`, plus `~/.claude/skills` |
| Instruction files | `CLAUDE.md`, `AGENTS.md`                                        |
| Cursor rules      | `.cursorrules`, `.cursor/rules/*.mdc`                           |

## Usage

```bash
npx skillary                  # scan your home directory, open the web UI
npx skillary ~/projects       # scan specific directories instead
npx skillary --no-open        # start the server without opening a browser
npx skillary --port 5000      # start looking for a free port here

npx skillary scan             # print everything to the terminal and exit
npx skillary scan ~/code --verbose   # ...and list the paths that were skipped
```

In the UI you can search across names, descriptions and file contents, filter
by format and scope, read any file as rendered markdown, and open it in your
editor.

Requires Node 20 or newer.

## Local-first, read-only

These are not marketing words, they are constraints the code is built around:

- **The server binds `127.0.0.1`, never `0.0.0.0`.** skillary indexes your home
  directory; a wildcard bind would hand that to everyone on the same wifi.
- **There are no write endpoints.** Not disabled ones — none exist. The only
  side effect in the entire surface is opening a file in your editor.
- **That one action is allow-listed.** `POST /api/open` accepts a path only if
  the scanner itself produced it; anything else is rejected. External programs
  are spawned with an argument array, never a shell string.
- **Nothing leaves your machine.** There is no telemetry, no network call, no
  account.
- **No dependencies.** The published package declares none — the CLI, the
  server and the web UI ship as one self-contained bundle, so `npx skillary`
  installs nothing but skillary.
- **The scan never throws.** It runs against a stranger's filesystem, so
  unreadable directories, symlink loops and malformed files become reported
  issues, not crashes.

## Status

Early. Expect the discovery rules and the UI to move.

Source, architecture notes and contributing:
[github.com/yurtsever/skillary](https://github.com/yurtsever/skillary)

## License

MIT

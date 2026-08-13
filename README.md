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

| Format             | Where                                                        |
| ------------------ | ------------------------------------------------------------ |
| Claude Skills      | `SKILL.md` under any `.claude/skills/`, plus `~/.claude/skills` |
| Instruction files  | `CLAUDE.md`, `AGENTS.md`                                      |
| Cursor rules       | `.cursorrules`, `.cursor/rules/*.mdc`                         |

Adding a format means writing one adapter — see [Architecture](#architecture).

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
- **The scan never throws.** It runs against a stranger's filesystem, so
  unreadable directories, symlink loops and malformed files become reported
  issues, not crashes.

## Architecture

A monorepo of small, plain packages:

| Path                               | npm name                             | Role                                            |
| ---------------------------------- | ------------------------------------ | ----------------------------------------------- |
| `packages/core`                    | `@skillary/core`                     | The scanner engine, types, frontmatter parser   |
| `packages/adapter-claude-skills`   | `@skillary/adapter-claude-skills`    | Claude Skills                                   |
| `packages/adapter-instruction-files` | `@skillary/adapter-instruction-files` | `CLAUDE.md` / `AGENTS.md`                    |
| `packages/adapter-cursor-rules`    | `@skillary/adapter-cursor-rules`     | Cursor rules                                    |
| `packages/cli`                     | `skillary`                           | The published binary: dispatcher, server, UI    |
| `apps/web`                         | —                                    | The web UI, statically exported into the binary |
| `packages/ui`                      | `@workspace/ui`                      | Shared shadcn components                        |

**One walk, many adapters.** `scan()` walks the filesystem exactly once and asks
every registered adapter "is this yours?" for each entry. Adapters never walk
the filesystem themselves, so scanning stays O(files) rather than
O(files × adapters).

**The UI ships inside the binary.** `apps/web` is a Next.js app built with
`output: 'export'`; the CLI build copies the export into `dist/ui`, and a Hono
server serves those files alongside the JSON API. `npx skillary` therefore needs
no network and installs no dependencies — the published package has none.

Adding a format is a new package implementing `FormatAdapter` plus one line in
`packages/cli/src/adapters.ts`. The scanner does not change.

## Development

Requires [bun](https://bun.sh) and Node 20+.

```bash
bun install
bun run build       # all packages (apps/web must build before packages/cli)
bun run test
bun run typecheck
bun run lint
```

Run the CLI you just built:

```bash
node packages/cli/dist/index.js scan ~/some/project
node packages/cli/dist/index.js ~/some/project
```

Working on the UI needs two processes, because `next dev` has no API of its own
— the Hono server in the CLI owns `/api/*`:

```bash
node packages/cli/dist/index.js --no-open   # terminal 1: API on 127.0.0.1:4820
bun run dev --filter=web                    # terminal 2: next dev on :3000
```

`next.config.ts` rewrites `/api/*` to port 4820 in development only.

Adding a shadcn component (this repo uses bun, not pnpm):

```bash
bunx shadcn@latest add button -c apps/web
```

Components land in `packages/ui/src/components`.

`CLAUDE.md` documents the conventions and the load-bearing build-graph details
in more depth.

## Status

Early. The published npm package is behind this repo — `0.0.2` is scan-only,
the web UI arrives with `0.0.3`.

## License

MIT

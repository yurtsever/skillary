# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

Package manager is **bun** (`packageManager: bun@1.3.14`), task runner is **Turborepo**. Run everything from the repo root:

```bash
bun install
bun run build       # turbo build — all packages
bun run test        # turbo test
bun run typecheck   # turbo typecheck
bun run lint        # turbo lint  (only web + ui define lint; see below)
bun run format      # turbo format (only web + ui)
bun run dev         # turbo dev — Next.js dev server
```

Scoping to one package uses turbo filters, e.g. `bun run build --filter=@skillary/core`.

Running a single test — vitest lives in the package, so invoke it there:

```bash
cd packages/adapter-claude-skills
bunx vitest run                              # this package's suite
bunx vitest run -t "never enters node_modules"   # one test by name
bunx vitest run src/index.test.ts             # one file
bunx vitest                                   # watch mode
```

Smoke-test the CLI against a real directory after building:

```bash
bun run build
node packages/cli/dist/index.js scan ~/some/project     # text output
node packages/cli/dist/index.js ~/some/project          # local web UI + browser
```

**Working on the web UI** needs two processes, because `next dev` has no API of
its own — the Hono server in the CLI owns `/api/*`:

```bash
node packages/cli/dist/index.js --no-open   # terminal 1: API on 127.0.0.1:4820
bun run dev --filter=web                    # terminal 2: next dev on :3000
```

`next.config.ts` rewrites `/api/*` from the dev server to port 4820. That
rewrite exists **only** in development — see "Static export" below.

Note: `README.md` is leftover text from the shadcn/ui monorepo template and documents `pnpm dlx`. This repo does not use pnpm — the bun equivalent for adding a shadcn component is `bunx shadcn@latest add button -c apps/web`, which lands in `packages/ui/src/components`.

## Two package families, two sets of conventions

This is the most important thing to know before editing configs. The repo mixes the actual product with the leftover scaffold of the shadcn/ui monorepo template, and they do **not** share build conventions.

**Product packages** (`skillary`, `@skillary/*`) — plain Node ESM libraries:

| Path | npm name | Role |
|---|---|---|
| `packages/core` | `@skillary/core` | Scanner engine, types, frontmatter parser |
| `packages/adapter-claude-skills` | `@skillary/adapter-claude-skills` | Claude Skills format adapter |
| `packages/cli` | `skillary` | The published binary — enables `npx skillary` |

- Built with plain `tsc -p tsconfig.json` into `dist/`; consumed via `exports` → `dist/index.js`.
- Extend the root **`tsconfig.base.json`** (NodeNext, strict, `noUncheckedIndexedAccess`, node-only lib).
- Have `build`, `test`, `typecheck` scripts — **no** `lint`/`format`. So `turbo lint` does not cover them.
- Tested with vitest.

**Next.js side** (`web`, `@workspace/*`) — Next.js 16 / React 19 / Tailwind v4 / shadcn:

- `apps/web` (the library UI), `packages/ui` (shared components), plus `packages/eslint-config` and `packages/typescript-config` which exist only to serve these two.
- Extend **`@workspace/typescript-config/*`**, not `tsconfig.base.json`.
- Have `lint`, `format`, `typecheck` — **no** `test`.

`apps/web` started as template scaffold but is now product: it is the web UI
that ships inside the npm package. `packages/ui` is still mostly scaffold.

When adding a package, pick the family it belongs to and follow that lineage consistently. The root `name` is `skillary-monorepo` precisely because the bare name `skillary` is reserved for `packages/cli` on npm.

## The CLI: two entry points, one binary

`packages/cli/src/index.ts` is a thin dispatcher:

| Invocation | Module | Behaviour |
|---|---|---|
| `skillary scan [paths] [--verbose]` | `scan-command.ts` | Scan and print, then exit |
| `skillary [paths] [--no-open] [--port n]` | `server.ts` | Serve the UI + API, open a browser |

Rules that hold the design together:

- **The server binds `127.0.0.1`, never `0.0.0.0`.** It indexes a home directory; a wildcard bind would publish that to the local network. Port 4820, walking up to 4839 if taken.
- **`POST /api/open` only accepts paths from the last scan result.** `server.ts` keeps an in-memory `Set` of `item.path` and rejects everything else with 403 — the endpoint can never be talked into launching a program on an arbitrary file.
- **External programs are spawned with an argv array, never a shell string** (`open.ts`). Paths with spaces or `;` stay one opaque argument.
- **No write endpoints exist.** Read-only is the product, not an oversight; "open in editor" is the only side effect in the whole surface.
- `node-server.ts` is a ~60-line `node:http` ↔ `fetch` bridge so that **hono is the only bundled runtime dependency** — no `@hono/node-server`.

Because tsup bundles them, `hono` and every `@skillary/*` package sit in **devDependencies**: the published `package.json` must declare zero runtime dependencies so `npx skillary` resolves nothing. Keep `noExternal` in `tsup.config.ts` in sync when adding a bundled dep.

## Static export and the UI's data path

`apps/web` builds with `output: 'export'` into `apps/web/out`, which the CLI build copies to `packages/cli/dist/ui`. Consequences worth knowing before editing `apps/web`:

- **`output: 'export'` and `rewrites` cannot coexist** — Next errors on unsupported features in dev when export is on. `next.config.ts` therefore switches on `NODE_ENV`: export in production, `/api/*` rewrite in development.
- **No `next/font/google`.** The build must work offline and the tarball must stay small; `app/fonts.css` sets system stacks for `--font-sans`/`--font-mono`/`--font-heading` instead.
- **No server components with data access, no route handlers.** The UI fetches `window.location.origin + "/api/scan"`; in production the origin *is* the Hono server.
- The UI re-declares `ScanResult`/`DiscoveredItem` in `apps/web/lib/api.ts` rather than importing `@skillary/core`. It only ever sees JSON, and a browser bundle should not depend on a node-only package.
- Markdown is rendered with `react-markdown` and **no `rehype-raw`** — skill files are untrusted input, so raw HTML in them stays inert. Never reach for `dangerouslySetInnerHTML` here.
- Adapters store `content` byte-for-byte (so search matches the file on disk). The reader pane strips the frontmatter block for display via `lib/content.ts`; frontmatter is surfaced as structured metadata instead.

## Scanner architecture

The core design lives across `packages/core/src/types.ts` and `scanner.ts`, and the docstrings there are the authoritative spec. The essentials:

**One walk, many adapters.** `scan(adapters, options)` walks the filesystem exactly once and asks every registered adapter `matches(entry)` for each entry. Adapters never walk the filesystem themselves — their only influence on traversal is `globalRoots(env)`, which contributes well-known absolute paths (e.g. `~/.claude/skills`). This keeps scanning O(files), not O(files × adapters).

**The scan runs against a stranger's machine, so it never throws.** Every failure mode is contained and surfaced as a `ScanIssue` in the result instead:

- Unreadable directories, adapter `matches()` throwing, adapter `parse()` throwing — all become issues; the scan continues.
- Directory symlinks are never followed (loop protection); dangling symlinks are silently ignored.
- Items are de-duplicated by absolute path, since global roots can sit inside a user-supplied root and roots can overlap.
- Roots nested inside another root are dropped before walking.

**Adapter contract** (`FormatAdapter`): `matches` must be cheap and synchronous — it runs for every walked entry. `parse` must return `[]` rather than throw on malformed input. `DEFAULT_EXCLUDES` in `scanner.ts` is deliberately not user-removable (removing `node_modules` on a home-dir scan is a footgun); users can only extend it. Hidden directories like `.claude` and `.cursor` **must** stay walkable — only explicit excludes are skipped.

Scope classification is path-derived: an item under `<home>/.claude/skills/` is `global`, otherwise the adapter looks for the `/.claude/skills/` marker and treats everything before it as `projectRoot`.

Adding a new format (CLAUDE.md, AGENTS.md, Cursor rules) means writing a new adapter package that implements `FormatAdapter` and registering it in `packages/cli/src/adapters.ts` — no scanner changes, and both the `scan` command and the server pick it up.

## Build-graph gotchas

Several settings in `turbo.json` are load-bearing and easy to break:

- **`test` declares `dependsOn: ["^build"]`.** The adapter tests import `@skillary/core` through its `exports` map, i.e. from `dist/`, not from source. Tests cannot run against an unbuilt core.
- **`dist/**` must stay in the `build` task's `outputs`.** Without it, a cache hit replays build logs without restoring `dist/`, and `turbo test` then reports success while nothing actually ran. Any new package that emits build artifacts needs its output directory covered here. `out/**` is there for the same reason, for the Next export.
- **`skillary#build` declares `dependsOn: ["^build", "web#build"]`.** The CLI build copies `apps/web/out`, which is not a package dependency and so is invisible to `^build`. The task id is `skillary#build`, **not** `cli#build` — turbo keys on the package name, and `packages/cli` is named `skillary`. A wrong id fails silently: turbo just ignores it and the two builds race.

`packages/cli`'s build is `tsup && node scripts/copy-ui.mjs`, in that order — tsup's `clean: true` wipes `dist/`, so the UI copy has to come second. `copy-ui.mjs` recurses by hand rather than using `cp -r` (not portable) or `fs.cp` (experimental on the Node 20 baseline).

`packages/core` uses `vitest run --passWithNoTests` because it has no test files yet and vitest otherwise exits 1, failing the whole `turbo test` run.

## Next.js version warning

`AGENTS.md` carries a rule that applies to any work in `apps/web`: this Next.js version (16.2.6) has breaking changes relative to model training data — APIs, conventions, and file structure may all differ. Read the relevant guide in `node_modules/next/dist/docs/` before writing app code, and heed deprecation notices.

## Formatting

Prettier is configured at the root with **no semicolons**, double quotes, 2-space tabs, `printWidth` 80, `trailingComma: es5`, plus the Tailwind plugin (`cn`/`cva` are registered as class-carrying functions). Note that the existing `@skillary/*` sources were written with semicolons and have not been run through Prettier — match the file you are editing rather than reformatting wholesale.

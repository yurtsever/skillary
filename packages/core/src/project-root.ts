import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

/** How many parent directories above the start directory we inspect. */
const MAX_PARENT_LEVELS = 6;

/**
 * Nearest enclosing project directory for a file found somewhere in a tree.
 *
 * Walks upwards from `startDir` looking for a project marker (`.git` or
 * `package.json`), stopping at `homeDir`, at the filesystem root, or after
 * MAX_PARENT_LEVELS — whichever comes first. Falls back to `startDir`.
 *
 * `.git` wins over `package.json` even when a `package.json` sits closer:
 * in a monorepo every workspace has its own package.json, and
 * `<repo>/packages/frontend/AGENTS.md` belongs to the repo, not to the
 * workspace.
 *
 * Never walks past the home directory — a stray `~/package.json` must not
 * turn the whole home directory into "the project".
 *
 * Deliberately synchronous: adapters call this once per discovered item
 * (inside `parse`), not once per walked directory, so the handful of
 * `existsSync` calls costs nothing next to reading the file itself. Never
 * call it from `matches`.
 */
export function findProjectRoot(startDir: string, homeDir: string): string {
  let packageRoot: string | undefined;
  let dir = startDir;

  for (let level = 0; level <= MAX_PARENT_LEVELS; level++) {
    if (dir === homeDir) break;
    if (existsSync(join(dir, ".git"))) return dir;
    if (!packageRoot && existsSync(join(dir, "package.json"))) packageRoot = dir;
    const parent = dirname(dir);
    if (parent === dir) break; // filesystem root
    dir = parent;
  }

  return packageRoot ?? startDir;
}

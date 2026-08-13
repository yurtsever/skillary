import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import {
  stableId,
  type DiscoveredItem,
  type FormatAdapter,
  type ScanEnv,
  type WalkEntry,
} from "@skillary/core";

/**
 * Instruction-files adapter (CLAUDE.md / CLAUDE.local.md / AGENTS.md).
 *
 * Unlike skills, these files carry no frontmatter and no directory
 * convention — they simply sit somewhere in a project (often several of
 * them, nested). Known locations:
 *
 * - global: ~/.claude/CLAUDE.md            (user memory)
 * - project: <project>/CLAUDE.md, <project>/packages/x/AGENTS.md, …
 *
 * We match on the file name (cheap) and derive project membership by
 * walking upwards for a project marker (`.git` / `package.json`).
 */
const INSTRUCTION_FILES = new Set(["CLAUDE.md", "CLAUDE.local.md", "AGENTS.md"]);

/** How many parent directories above the file we inspect for a project marker. */
const MAX_PARENT_LEVELS = 6;

const MAX_DESCRIPTION_LENGTH = 120;

/**
 * Nearest enclosing project directory for a nested instruction file.
 *
 * `.git` wins over `package.json` even when a `package.json` sits closer:
 * in a monorepo every workspace has its own package.json, and
 * `<repo>/packages/frontend/AGENTS.md` belongs to the repo, not to the
 * workspace. Falls back to the file's own directory when nothing is found.
 *
 * Sync I/O is fine here — this runs in `parse` (async, per matched file),
 * never in `matches`.
 */
function findProjectRoot(startDir: string, homeDir: string): string {
  let packageRoot: string | undefined;
  let dir = startDir;

  for (let level = 0; level <= MAX_PARENT_LEVELS; level++) {
    // Never walk past the home directory: a stray ~/package.json must not
    // turn the whole home directory into "the project".
    if (dir === homeDir) break;
    if (existsSync(join(dir, ".git"))) return dir;
    if (!packageRoot && existsSync(join(dir, "package.json"))) packageRoot = dir;
    const parent = dirname(dir);
    if (parent === dir) break; // filesystem root
    dir = parent;
  }

  return packageRoot ?? startDir;
}

function truncate(text: string): string {
  if (text.length <= MAX_DESCRIPTION_LENGTH) return text;
  return text.slice(0, MAX_DESCRIPTION_LENGTH - 1).trimEnd() + "…";
}

/** First markdown heading, else first non-empty line, capped at 120 chars. */
function deriveDescription(raw: string): string | undefined {
  let firstNonEmpty: string | undefined;

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const heading = /^#{1,6}\s+(.*\S)\s*$/.exec(trimmed);
    if (heading) return truncate(heading[1]!);
    firstNonEmpty ??= trimmed;
  }

  return firstNonEmpty === undefined ? undefined : truncate(firstNonEmpty);
}

export function instructionFilesAdapter(): FormatAdapter {
  return {
    id: "instruction-files",
    displayName: "Instruction File",

    globalRoots(env: ScanEnv): string[] {
      // The global CLAUDE.md lives directly in ~/.claude; the scanner walks
      // recursively from here (and de-duplicates against other roots, so the
      // overlap with ~/.claude/skills is harmless).
      return [join(env.homeDir, ".claude")];
    },

    matches(entry: WalkEntry): boolean {
      return entry.isFile && INSTRUCTION_FILES.has(entry.name);
    },

    async parse(entry: WalkEntry, env: ScanEnv): Promise<DiscoveredItem[]> {
      let raw: string;
      try {
        raw = await readFile(entry.absPath, "utf8");
      } catch {
        // Contract: parse never throws. An unreadable file is simply not an item.
        return [];
      }

      const isGlobal = entry.absPath === join(env.homeDir, ".claude", "CLAUDE.md");
      const fileDir = dirname(entry.absPath);
      const projectRoot = isGlobal ? undefined : findProjectRoot(fileDir, env.homeDir);

      const name = projectRoot
        ? `${basename(projectRoot) || projectRoot}/${entry.name}`
        : `${entry.name} (global)`;

      return [
        {
          id: stableId(entry.absPath),
          format: "instruction-files",
          formatLabel: "Instruction File",
          name,
          description: deriveDescription(raw),
          path: entry.absPath,
          scope: isGlobal ? "global" : "project",
          projectRoot,
          content: raw,
          metadata: {
            fileName: entry.name,
            relPathInProject: relative(projectRoot ?? env.homeDir, entry.absPath),
          },
        },
      ];
    },
  };
}

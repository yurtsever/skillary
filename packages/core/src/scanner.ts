import { createHash } from "node:crypto";
import { opendir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";
import type {
  DiscoveredItem,
  FormatAdapter,
  ScanEnv,
  ScanIssue,
  ScanOptions,
  ScanResult,
  WalkEntry,
} from "./types.js";

/**
 * Directories we never descend into. Chosen for the 99% case: dependency
 * trees, build output, VCS internals, caches. Users can extend but not
 * remove these via options (removal = footgun on a home-dir scan).
 */
const DEFAULT_EXCLUDES = [
  "node_modules",
  ".git",
  ".hg",
  ".svn",
  "dist",
  "build",
  "out",
  ".next",
  ".turbo",
  ".cache",
  ".venv",
  "venv",
  "__pycache__",
  "target", // rust/maven
  "Library", // macOS app data
  "AppData", // Windows app data
  ".Trash",
];

const DEFAULT_MAX_DEPTH = 12;

export function stableId(absPath: string): string {
  return createHash("sha1").update(absPath).digest("hex").slice(0, 12);
}

function defaultEnv(partial?: Partial<ScanEnv>): ScanEnv {
  return {
    homeDir: partial?.homeDir ?? homedir(),
    platform: partial?.platform ?? process.platform,
  };
}

/**
 * Walk `roots` once, dispatching every entry to every adapter's `matches`.
 *
 * Defensive guarantees:
 * - never throws: unreadable dirs/files become ScanIssues
 * - never follows directory symlinks (loop protection)
 * - adapter parse errors are contained per file
 * - duplicate paths (overlapping roots, global roots inside a walked root)
 *   are de-duplicated by absolute path
 */
export async function scan(
  adapters: FormatAdapter[],
  options: ScanOptions = {},
): Promise<ScanResult> {
  const started = Date.now();
  const env = defaultEnv(options.env);
  const excludes = new Set([...DEFAULT_EXCLUDES, ...(options.excludeDirs ?? [])]);
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;

  const issues: ScanIssue[] = [];
  const items: DiscoveredItem[] = [];
  const seenItemPaths = new Set<string>();
  const scannedRoots: string[] = [];

  // 1. Collect roots: user-provided (or home) + adapter global roots.
  const rootSet = new Set<string>();
  for (const r of options.roots ?? [env.homeDir]) rootSet.add(resolve(r));
  for (const adapter of adapters) {
    for (const r of adapter.globalRoots?.(env) ?? []) rootSet.add(resolve(r));
  }

  // Drop roots nested inside another root (would double-walk).
  const roots = [...rootSet].filter(
    (r) => ![...rootSet].some((other) => other !== r && r.startsWith(other + "/")),
  );

  const handleEntry = async (entry: WalkEntry): Promise<void> => {
    for (const adapter of adapters) {
      let matched = false;
      try {
        matched = adapter.matches(entry);
      } catch (err) {
        issues.push({
          path: entry.absPath,
          adapter: adapter.id,
          message: `matches() threw: ${String(err)}`,
        });
        continue;
      }
      if (!matched) continue;
      try {
        for (const item of await adapter.parse(entry, env)) {
          if (seenItemPaths.has(item.path)) continue;
          seenItemPaths.add(item.path);
          items.push(item);
        }
      } catch (err) {
        issues.push({
          path: entry.absPath,
          adapter: adapter.id,
          message: `parse() threw: ${String(err)}`,
        });
      }
    }
  };

  const walk = async (dir: string, root: string, depth: number): Promise<void> => {
    if (depth > maxDepth) return;
    let handle;
    try {
      handle = await opendir(dir);
    } catch (err) {
      issues.push({ path: dir, message: `cannot open dir: ${String(err)}` });
      return;
    }
    for await (const dirent of handle) {
      const absPath = join(dir, dirent.name);
      // Loop protection: never follow directory symlinks.
      if (dirent.isSymbolicLink()) {
        try {
          const s = await stat(absPath); // follows the link
          if (s.isDirectory()) continue;
          await handleEntry({
            name: dirent.name,
            absPath,
            relPath: relative(root, absPath),
            isFile: s.isFile(),
            isDirectory: false,
          });
        } catch {
          // dangling symlink — ignore silently, extremely common
        }
        continue;
      }
      if (dirent.isDirectory()) {
        // Hidden dirs (.claude, .cursor) MUST be walked — only skip explicit excludes.
        if (excludes.has(dirent.name)) continue;
        const entry: WalkEntry = {
          name: dirent.name,
          absPath,
          relPath: relative(root, absPath),
          isFile: false,
          isDirectory: true,
        };
        await handleEntry(entry);
        await walk(absPath, root, depth + 1);
      } else if (dirent.isFile()) {
        await handleEntry({
          name: dirent.name,
          absPath,
          relPath: relative(root, absPath),
          isFile: true,
          isDirectory: false,
        });
      }
    }
  };

  for (const root of roots) {
    try {
      const s = await stat(root);
      if (!s.isDirectory()) continue;
    } catch {
      continue; // non-existent global root — fine
    }
    scannedRoots.push(root);
    await walk(root, root, 0);
  }

  return { items, issues, scannedRoots, durationMs: Date.now() - started };
}

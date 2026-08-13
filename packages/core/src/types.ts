/**
 * Core types for skillary.
 *
 * Design principle: the scanner walks the filesystem exactly once and asks
 * every registered adapter "is this yours?". Adapters never walk the
 * filesystem themselves (except for their well-known global roots) — this
 * keeps scanning O(files), not O(files × adapters × walks).
 */

/** A single discovered instruction artifact (skill, rules file, memory file …). */
export interface DiscoveredItem {
  /** Stable id derived from the absolute path (safe as a React key / URL param). */
  id: string;
  /** Adapter id that produced this item, e.g. "claude-skills". */
  format: string;
  /** Human-readable format label, e.g. "Claude Skill". */
  formatLabel: string;
  /** Display name (frontmatter name, filename, …). */
  name: string;
  /** Optional description (e.g. from SKILL.md frontmatter). */
  description?: string;
  /** Absolute path to the file. */
  path: string;
  /** Whether the item lives in a global location (~/.claude/…) or inside a project. */
  scope: "global" | "project";
  /** Project root directory, when scope is "project". */
  projectRoot?: string;
  /** Raw file content (markdown). */
  content: string;
  /** Parsed extra data an adapter wants to expose (frontmatter fields etc.). */
  metadata?: Record<string, unknown>;
}

/** Minimal info about a filesystem entry passed to adapter matching. */
export interface WalkEntry {
  /** Base name, e.g. "SKILL.md". */
  name: string;
  /** Absolute path. */
  absPath: string;
  /** Path relative to the scan root that produced it. */
  relPath: string;
  isFile: boolean;
  isDirectory: boolean;
}

/** Environment info adapters may need to resolve well-known locations. */
export interface ScanEnv {
  /** User home directory. */
  homeDir: string;
  /** Platform, as in Node's process.platform. */
  platform: NodeJS.Platform;
}

/** A non-fatal problem encountered during scanning. Scans never throw. */
export interface ScanIssue {
  path: string;
  adapter?: string;
  message: string;
}

export interface ScanResult {
  items: DiscoveredItem[];
  issues: ScanIssue[];
  /** Directories that were actually walked (for display/debugging). */
  scannedRoots: string[];
  durationMs: number;
}

/**
 * A format adapter teaches the scanner one file convention.
 *
 * Contract:
 * - `matches` must be cheap and synchronous (called for every walked entry).
 * - `parse` must never throw for malformed input — return [] and let the
 *   scanner record an issue instead. Defensive by design: a broken file on a
 *   stranger's machine must never kill the whole scan.
 */
export interface FormatAdapter {
  /** Stable id, e.g. "claude-skills". */
  id: string;
  /** Human-readable label, e.g. "Claude Skill". */
  displayName: string;
  /**
   * Well-known global locations to scan in addition to user-provided roots,
   * e.g. ["~/.claude/skills"]. Return absolute paths; non-existent paths are
   * silently skipped by the scanner.
   */
  globalRoots?(env: ScanEnv): string[];
  /** Cheap check whether this entry belongs to this adapter. */
  matches(entry: WalkEntry): boolean;
  /** Parse a matched entry into zero or more items. */
  parse(entry: WalkEntry, env: ScanEnv): Promise<DiscoveredItem[]>;
}

export interface ScanOptions {
  /** Root directories to walk. Defaults to [homeDir] when omitted. */
  roots?: string[];
  /** Directory names that are never entered. */
  excludeDirs?: string[];
  /** Maximum directory depth below each root. */
  maxDepth?: number;
  env?: Partial<ScanEnv>;
}

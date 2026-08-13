import { readFile } from "node:fs/promises";
import { basename, dirname, join, sep } from "node:path";
import {
  findProjectRoot,
  parseFrontmatter,
  stableId,
  type DiscoveredItem,
  type FormatAdapter,
  type ScanEnv,
  type WalkEntry,
} from "@skillary/core";

/**
 * Cursor Rules adapter — two generations, both still in the wild:
 *
 * - legacy: <project>/.cursorrules            (single plain-text file)
 * - modern: <project>/.cursor/rules/*.mdc     (MDC = markdown + frontmatter)
 *
 * Projects mid-migration carry both, so neither is treated as replacing the
 * other. Cursor rules are always project-scoped — there is no global location,
 * hence no `globalRoots`.
 *
 * The `.mdc` extension alone means nothing: only files *under* `.cursor/rules/`
 * are rules. Matching on the extension would flood the library with unrelated
 * markdown.
 */
const LEGACY_FILE = ".cursorrules";
const MDC_EXTENSION = ".mdc";

/** Path segment a `.mdc` file must sit under, built platform-neutrally. */
const RULES_MARKER = sep + join(".cursor", "rules") + sep;

const MAX_DESCRIPTION_LENGTH = 120;

/** First non-empty line, capped at 120 chars. */
function firstLine(text: string): string | undefined {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    return trimmed.length <= MAX_DESCRIPTION_LENGTH
      ? trimmed
      : trimmed.slice(0, MAX_DESCRIPTION_LENGTH - 1).trimEnd() + "…";
  }
  return undefined;
}

/**
 * Where to start looking for the project root.
 *
 * For `.mdc` files that is the directory holding `.cursor`, not the rule's own
 * directory — rules may be nested (`.cursor/rules/frontend/react.mdc`).
 * `findProjectRoot` takes it from there, so nested-in-a-monorepo cases resolve
 * exactly like they do for the other adapters.
 */
function ruleStartDir(absPath: string): string {
  const idx = absPath.indexOf(RULES_MARKER);
  return idx === -1 ? dirname(absPath) : absPath.slice(0, idx);
}

export function cursorRulesAdapter(): FormatAdapter {
  return {
    id: "cursor-rules",
    displayName: "Cursor Rule",

    matches(entry: WalkEntry): boolean {
      if (!entry.isFile) return false;
      if (entry.name === LEGACY_FILE) return true;
      return entry.name.endsWith(MDC_EXTENSION) && entry.absPath.includes(RULES_MARKER);
    },

    async parse(entry: WalkEntry, env: ScanEnv): Promise<DiscoveredItem[]> {
      let raw: string;
      try {
        raw = await readFile(entry.absPath, "utf8");
      } catch {
        // Contract: parse never throws. An unreadable file is simply not an item.
        return [];
      }

      const isLegacy = entry.name === LEGACY_FILE;
      const startDir = isLegacy ? dirname(entry.absPath) : ruleStartDir(entry.absPath);
      const projectRoot = findProjectRoot(startDir, env.homeDir);
      const projectName = basename(projectRoot) || projectRoot;

      let name: string;
      let description: string | undefined;
      const metadata: Record<string, unknown> = {
        generation: isLegacy ? "legacy" : "mdc",
        fileName: entry.name,
      };

      if (isLegacy) {
        name = `${projectName}/${LEGACY_FILE}`;
        description = firstLine(raw);
      } else {
        const { data, body } = parseFrontmatter(raw);
        name = `${projectName}/${basename(entry.name, MDC_EXTENSION)}`;
        description = data["description"] || firstLine(body);
        if (data["globs"] !== undefined) metadata["globs"] = data["globs"];
        if (data["alwaysApply"] !== undefined) {
          metadata["alwaysApply"] = data["alwaysApply"] === "true";
        }
      }

      return [
        {
          id: stableId(entry.absPath),
          format: "cursor-rules",
          formatLabel: "Cursor Rule",
          name,
          description,
          path: entry.absPath,
          scope: "project",
          projectRoot,
          content: raw,
          metadata,
        },
      ];
    },
  };
}

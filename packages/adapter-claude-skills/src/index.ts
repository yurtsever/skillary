import { readFile } from "node:fs/promises";
import { basename, dirname, join, sep } from "node:path";
import {
  parseFrontmatter,
  stableId,
  type DiscoveredItem,
  type FormatAdapter,
  type ScanEnv,
  type WalkEntry,
} from "@skillary/core";

/**
 * Claude Skills adapter.
 *
 * Convention: a skill is a directory containing a SKILL.md with YAML
 * frontmatter (`name`, `description`). Known locations:
 *
 * - global: ~/.claude/skills/<skill-name>/SKILL.md
 * - project: <project>/.claude/skills/<skill-name>/SKILL.md
 *
 * We match on the SKILL.md file itself (cheap name check), then derive
 * everything else from its path.
 */
export function claudeSkillsAdapter(): FormatAdapter {
  return {
    id: "claude-skills",
    displayName: "Claude Skill",

    globalRoots(env: ScanEnv): string[] {
      return [join(env.homeDir, ".claude", "skills")];
    },

    matches(entry: WalkEntry): boolean {
      return entry.isFile && entry.name === "SKILL.md";
    },

    async parse(entry: WalkEntry, env: ScanEnv): Promise<DiscoveredItem[]> {
      const raw = await readFile(entry.absPath, "utf8");
      const { data } = parseFrontmatter(raw);

      const skillDir = dirname(entry.absPath);
      const globalPrefix = join(env.homeDir, ".claude", "skills") + sep;
      const isGlobal = entry.absPath.startsWith(globalPrefix);

      let projectRoot: string | undefined;
      if (!isGlobal) {
        // <project>/.claude/skills/<skill>/SKILL.md → project root is before the marker
        const marker = sep + join(".claude", "skills") + sep;
        const idx = entry.absPath.indexOf(marker);
        if (idx !== -1) projectRoot = entry.absPath.slice(0, idx);
      }

      return [
        {
          id: stableId(entry.absPath),
          format: "claude-skills",
          formatLabel: "Claude Skill",
          name: data["name"] ?? basename(skillDir),
          description: data["description"],
          path: entry.absPath,
          scope: isGlobal ? "global" : "project",
          projectRoot,
          content: raw,
          metadata: data,
        },
      ];
    },
  };
}

import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { scan } from "@skillary/core";
import { claudeSkillsAdapter } from "./index.js";

/**
 * These tests simulate a stranger's machine — the project's #1 risk.
 * Fixture layout:
 *
 *   <home>/
 *     .claude/skills/pdf-tools/SKILL.md          ← global skill
 *     projects/app-a/.claude/skills/deploy/SKILL.md  ← project skill
 *     projects/app-a/node_modules/evil/SKILL.md  ← must be skipped
 *     projects/app-b/.claude/skills/broken/SKILL.md  ← unreadable content is ok, malformed frontmatter must not crash
 *     loop/self → loop (symlink cycle)           ← must not hang
 */
let home: string;

async function writeSkill(dir: string, name: string, description: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, "SKILL.md"),
    `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n\nBody.\n`,
    "utf8",
  );
}

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "skillary-home-"));
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

describe("scanner + claude-skills adapter", () => {
  it("finds global and project skills and classifies scope", async () => {
    await writeSkill(join(home, ".claude", "skills", "pdf-tools"), "pdf-tools", "Work with PDFs");
    await writeSkill(
      join(home, "projects", "app-a", ".claude", "skills", "deploy"),
      "deploy",
      "Deploy the app",
    );

    const result = await scan([claudeSkillsAdapter()], { env: { homeDir: home } });

    expect(result.issues).toEqual([]);
    expect(result.items).toHaveLength(2);

    const global = result.items.find((i) => i.name === "pdf-tools");
    expect(global?.scope).toBe("global");
    expect(global?.description).toBe("Work with PDFs");

    const project = result.items.find((i) => i.name === "deploy");
    expect(project?.scope).toBe("project");
    expect(project?.projectRoot).toBe(join(home, "projects", "app-a"));
  });

  it("never enters node_modules", async () => {
    await writeSkill(join(home, "projects", "app-a", "node_modules", "evil"), "evil", "nope");

    const result = await scan([claudeSkillsAdapter()], { env: { homeDir: home } });

    expect(result.items).toHaveLength(0);
  });

  it("survives malformed frontmatter without crashing the scan", async () => {
    const dir = join(home, ".claude", "skills", "broken");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "SKILL.md"), "---\n:::: not yaml at all\n---\nbody", "utf8");
    await writeSkill(join(home, ".claude", "skills", "good"), "good", "Still found");

    const result = await scan([claudeSkillsAdapter()], { env: { homeDir: home } });

    // both files are found; the broken one falls back to its directory name
    expect(result.items).toHaveLength(2);
    expect(result.items.map((i) => i.name).sort()).toEqual(["broken", "good"]);
  });

  it("does not hang on symlink cycles", async () => {
    const loop = join(home, "loop");
    await mkdir(loop, { recursive: true });
    await symlink(loop, join(loop, "self"), "dir").catch(() => {
      /* platforms without symlink perms: test degrades to a plain scan */
    });
    await writeSkill(join(home, ".claude", "skills", "x"), "x", "d");

    const result = await scan([claudeSkillsAdapter()], { env: { homeDir: home } });

    expect(result.items).toHaveLength(1);
  }, 5_000);

  it("falls back to directory name when frontmatter has no name", async () => {
    const dir = join(home, ".claude", "skills", "unnamed-skill");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "SKILL.md"), "# Just a heading\n\nNo frontmatter.\n", "utf8");

    const result = await scan([claudeSkillsAdapter()], { env: { homeDir: home } });

    expect(result.items[0]?.name).toBe("unnamed-skill");
  });
});

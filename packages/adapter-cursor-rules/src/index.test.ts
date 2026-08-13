import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { scan } from "@skillary/core";
import { claudeSkillsAdapter } from "@skillary/adapter-claude-skills";
import { instructionFilesAdapter } from "@skillary/adapter-instruction-files";
import { cursorRulesAdapter } from "./index.js";

/**
 * Fixtures cover both Cursor generations plus the negative case that keeps the
 * library clean:
 *
 *   <project>/.cursorrules                  ← legacy
 *   <project>/.cursor/rules/typescript.mdc  ← modern
 *   <project>/docs/notes.mdc                ← NOT a rule
 */
let home: string;

async function write(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, "utf8");
}

/** A directory that looks like a git repo (the scanner never walks into .git). */
async function gitRepo(dir: string): Promise<string> {
  await mkdir(join(dir, ".git"), { recursive: true });
  return dir;
}

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "skillary-home-"));
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

describe("scanner + cursor-rules adapter", () => {
  it("finds a legacy .cursorrules file next to .git", async () => {
    const project = await gitRepo(join(home, "projects", "app-a"));
    await write(
      join(project, ".cursorrules"),
      "You are a senior TypeScript engineer.\nAlways use bun.\n",
    );

    const result = await scan([cursorRulesAdapter()], { env: { homeDir: home } });

    expect(result.issues).toEqual([]);
    expect(result.items).toHaveLength(1);

    const item = result.items[0]!;
    expect(item.scope).toBe("project");
    expect(item.projectRoot).toBe(project);
    expect(item.name).toBe("app-a/.cursorrules");
    expect(item.formatLabel).toBe("Cursor Rule");
    expect(item.metadata?.["generation"]).toBe("legacy");
    expect(item.description).toBe("You are a senior TypeScript engineer.");
  });

  it("finds a modern .mdc rule and reads its frontmatter", async () => {
    const project = await gitRepo(join(home, "projects", "app-a"));
    await write(
      join(project, ".cursor", "rules", "typescript.mdc"),
      '---\ndescription: TypeScript conventions\nglobs: "**/*.ts"\nalwaysApply: false\n---\n\nUse strict mode.\n',
    );

    const result = await scan([cursorRulesAdapter()], { env: { homeDir: home } });

    expect(result.issues).toEqual([]);
    expect(result.items).toHaveLength(1);

    const item = result.items[0]!;
    expect(item.scope).toBe("project");
    expect(item.projectRoot).toBe(project);
    expect(item.name).toBe("app-a/typescript");
    expect(item.name.endsWith("/typescript")).toBe(true);
    expect(item.description).toBe("TypeScript conventions");
    expect(item.metadata?.["generation"]).toBe("mdc");
    expect(item.metadata?.["globs"]).toBe("**/*.ts");
    expect(item.metadata?.["alwaysApply"]).toBe(false);
  });

  it("finds both generations in the same project (migration reality)", async () => {
    const project = await gitRepo(join(home, "projects", "migrating"));
    await write(join(project, ".cursorrules"), "Legacy instructions.\n");
    await write(
      join(project, ".cursor", "rules", "style.mdc"),
      "---\ndescription: Style rules\n---\n\nTwo spaces.\n",
    );

    const result = await scan([cursorRulesAdapter()], { env: { homeDir: home } });

    expect(result.issues).toEqual([]);
    expect(result.items).toHaveLength(2);
    expect(result.items.map((i) => i.metadata?.["generation"]).sort()).toEqual(["legacy", "mdc"]);
    expect(result.items.every((i) => i.projectRoot === project)).toBe(true);
  });

  it("ignores .mdc files outside .cursor/rules", async () => {
    const project = await gitRepo(join(home, "projects", "app-a"));
    await write(join(project, "docs", "notes.mdc"), "# Just some notes\n");
    await write(join(project, ".cursor", "rules", "real.mdc"), "---\ndescription: Real\n---\n");

    const result = await scan([cursorRulesAdapter()], { env: { homeDir: home } });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.name).toBe("app-a/real");
    expect(result.items.some((i) => i.path.includes("notes.mdc"))).toBe(false);
  });

  it("runs alongside the other two adapters without duplicates", async () => {
    const project = await gitRepo(join(home, "projects", "combo"));
    await write(join(project, "CLAUDE.md"), "# Combo project\n");
    await write(join(project, ".cursorrules"), "Be concise.\n");
    await write(
      join(project, ".claude", "skills", "deploy", "SKILL.md"),
      "---\nname: deploy\ndescription: Deploy the app\n---\n\n# deploy\n",
    );

    const result = await scan(
      [claudeSkillsAdapter(), instructionFilesAdapter(), cursorRulesAdapter()],
      { env: { homeDir: home } },
    );

    expect(result.issues).toEqual([]);
    expect(result.items).toHaveLength(3);
    expect(new Set(result.items.map((i) => i.path)).size).toBe(3);
    expect(result.items.map((i) => i.format).sort()).toEqual([
      "claude-skills",
      "cursor-rules",
      "instruction-files",
    ]);
    expect(result.items.every((i) => i.projectRoot === project)).toBe(true);
  });
});

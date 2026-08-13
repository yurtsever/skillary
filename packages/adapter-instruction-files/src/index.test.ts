import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { scan } from "@skillary/core";
import { claudeSkillsAdapter } from "@skillary/adapter-claude-skills";
import { instructionFilesAdapter } from "./index.js";

/**
 * Fixtures mirror the real shapes we care about:
 *
 *   <home>/.claude/CLAUDE.md                     ← global user memory
 *   <home>/projects/app-a/{.git,CLAUDE.md}       ← plain project file
 *   <home>/repo/{.git,packages/frontend/AGENTS.md} ← nested monorepo file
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

describe("scanner + instruction-files adapter", () => {
  it("finds the global ~/.claude/CLAUDE.md and classifies it as global", async () => {
    await write(join(home, ".claude", "CLAUDE.md"), "# User Memory\n\nAlways use bun.\n");

    const result = await scan([instructionFilesAdapter()], { env: { homeDir: home } });

    expect(result.issues).toEqual([]);
    expect(result.items).toHaveLength(1);

    const item = result.items[0]!;
    expect(item.scope).toBe("global");
    expect(item.projectRoot).toBeUndefined();
    expect(item.name).toBe("CLAUDE.md (global)");
    expect(item.description).toBe("User Memory");
    expect(item.formatLabel).toBe("Instruction File");
  });

  it("attributes a project CLAUDE.md to the directory holding .git", async () => {
    const project = await gitRepo(join(home, "projects", "app-a"));
    await write(join(project, "CLAUDE.md"), "# App A\n\nRun bun test.\n");

    const result = await scan([instructionFilesAdapter()], { env: { homeDir: home } });

    expect(result.issues).toEqual([]);
    expect(result.items).toHaveLength(1);

    const item = result.items[0]!;
    expect(item.scope).toBe("project");
    expect(item.projectRoot).toBe(project);
    expect(item.name).toBe("app-a/CLAUDE.md");
    expect(item.metadata?.["relPathInProject"]).toBe("CLAUDE.md");
    expect(item.content).toContain("Run bun test.");
  });

  it("attributes a nested AGENTS.md to the repo root, not its own directory", async () => {
    const repo = await gitRepo(join(home, "repo"));
    await write(join(repo, "packages", "frontend", "AGENTS.md"), "# Frontend rules\n");

    const result = await scan([instructionFilesAdapter()], { env: { homeDir: home } });

    expect(result.items).toHaveLength(1);

    const item = result.items[0]!;
    expect(item.projectRoot).toBe(repo);
    expect(item.name).toBe("repo/AGENTS.md");
    expect(item.metadata?.["relPathInProject"]).toBe(join("packages", "frontend", "AGENTS.md"));
  });

  it("prefers the repo root over a nearer package.json", async () => {
    const repo = await gitRepo(join(home, "monorepo"));
    await write(join(repo, "packages", "frontend", "package.json"), "{}\n");
    await write(join(repo, "packages", "frontend", "AGENTS.md"), "# Frontend rules\n");

    const result = await scan([instructionFilesAdapter()], { env: { homeDir: home } });

    expect(result.items[0]?.projectRoot).toBe(repo);
  });

  it("falls back to the first non-empty line when there is no heading", async () => {
    const plain = await gitRepo(join(home, "plain"));
    await write(join(plain, "CLAUDE.md"), "\n\nJust a plain first line.\nAnd a second one.\n");

    const long = await gitRepo(join(home, "long"));
    await write(join(long, "AGENTS.md"), `${"x".repeat(300)}\n`);

    const result = await scan([instructionFilesAdapter()], { env: { homeDir: home } });

    expect(result.issues).toEqual([]);
    expect(result.items).toHaveLength(2);

    const plainItem = result.items.find((i) => i.projectRoot === plain);
    expect(plainItem?.description).toBe("Just a plain first line.");

    const longItem = result.items.find((i) => i.projectRoot === long);
    expect(longItem?.description?.length).toBeLessThanOrEqual(120);
    expect(longItem?.description?.endsWith("…")).toBe(true);
  });

  it("finds CLAUDE.local.md next to a package.json", async () => {
    const project = join(home, "projects", "app-b");
    await write(join(project, "package.json"), '{ "name": "app-b" }\n');
    await write(join(project, "CLAUDE.local.md"), "# Local overrides\n");

    const result = await scan([instructionFilesAdapter()], { env: { homeDir: home } });

    expect(result.items).toHaveLength(1);

    const item = result.items[0]!;
    expect(item.name).toBe("app-b/CLAUDE.local.md");
    expect(item.projectRoot).toBe(project);
    expect(item.metadata?.["fileName"]).toBe("CLAUDE.local.md");
  });

  it("runs alongside the claude-skills adapter without duplicates", async () => {
    const project = await gitRepo(join(home, "projects", "combo"));
    await write(join(project, "CLAUDE.md"), "# Combo project\n");
    await write(
      join(project, ".claude", "skills", "deploy", "SKILL.md"),
      "---\nname: deploy\ndescription: Deploy the app\n---\n\n# deploy\n",
    );

    const result = await scan([claudeSkillsAdapter(), instructionFilesAdapter()], {
      env: { homeDir: home },
    });

    expect(result.issues).toEqual([]);
    expect(result.items).toHaveLength(2);
    expect(new Set(result.items.map((i) => i.path)).size).toBe(2);
    expect(result.items.map((i) => i.format).sort()).toEqual([
      "claude-skills",
      "instruction-files",
    ]);

    const skill = result.items.find((i) => i.format === "claude-skills");
    expect(skill?.name).toBe("deploy");
    expect(skill?.projectRoot).toBe(project);

    const instruction = result.items.find((i) => i.format === "instruction-files");
    expect(instruction?.name).toBe("combo/CLAUDE.md");
    expect(instruction?.projectRoot).toBe(project);
  });
});

import type { FormatAdapter } from "@skillary/core";
import { claudeSkillsAdapter } from "@skillary/adapter-claude-skills";
import { instructionFilesAdapter } from "@skillary/adapter-instruction-files";
import { cursorRulesAdapter } from "@skillary/adapter-cursor-rules";

/**
 * The set of formats this CLI knows about. Adding a format means adding an
 * adapter package here — the scanner itself never changes.
 */
export function allAdapters(): FormatAdapter[] {
  return [claudeSkillsAdapter(), instructionFilesAdapter(), cursorRulesAdapter()];
}

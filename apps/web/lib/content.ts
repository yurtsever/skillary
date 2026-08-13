/**
 * Presentation helpers for a DiscoveredItem's raw file content.
 *
 * Adapters deliberately keep `content` as the byte-for-byte file text so that
 * search matches what is actually on disk. The reader pane wants the prose:
 * the frontmatter block is already surfaced as structured metadata, and
 * leaving it in makes markdown render `--- name: x description: …` as a stray
 * rule and paragraph.
 */
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/

export function stripFrontmatter(content: string): string {
  return content.replace(FRONTMATTER, "")
}

/** Metadata keys the detail view already renders as the title and subtitle. */
const ALREADY_SHOWN = new Set(["name", "description"])

export function displayMetadata(
  metadata: Record<string, unknown> | undefined
): Array<[string, unknown]> {
  if (!metadata) return []
  return Object.entries(metadata).filter(
    ([key, value]) => !ALREADY_SHOWN.has(key) && value !== "" && value !== undefined
  )
}

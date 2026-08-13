/**
 * Tiny YAML-frontmatter reader for the common SKILL.md shape:
 *
 *   ---
 *   name: my-skill
 *   description: Does things.
 *   ---
 *
 * Deliberately minimal (flat `key: value` pairs only) to keep the dependency
 * tree short. If real-world files need nested YAML, swap this for the `yaml`
 * package — the call-site API stays the same.
 */
export interface Frontmatter {
  data: Record<string, string>;
  body: string;
}

export function parseFrontmatter(raw: string): Frontmatter {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
  if (!m) return { data: {}, body: raw };
  const data: Record<string, string> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    // strip simple quoting
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) data[key] = value;
  }
  return { data, body: raw.slice(m[0].length) };
}

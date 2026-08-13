import { scan } from "@skillary/core";
import { allAdapters } from "./adapters.js";

/**
 * `skillary scan [paths...] [--verbose]` — the Milestone 1 text output,
 * unchanged. With no paths the scanner falls back to the home directory.
 */
export async function runScanCommand(args: string[]): Promise<void> {
  const verbose = args.includes("--verbose");
  const roots = args.filter((a) => !a.startsWith("--"));

  const result = await scan(allAdapters(), {
    roots: roots.length > 0 ? roots : undefined,
  });

  console.log(`\nskillary — scanned ${result.scannedRoots.length} root(s) in ${result.durationMs} ms\n`);

  if (result.items.length === 0) {
    console.log("No skills found. Try passing a directory: skillary scan ~/projects\n");
  } else {
    const byScope = { global: 0, project: 0 };
    for (const item of result.items) byScope[item.scope]++;
    console.log(`Found ${result.items.length} item(s) — ${byScope.global} global, ${byScope.project} in projects:\n`);
    for (const item of result.items) {
      const scope = item.scope === "global" ? "[global]" : `[${item.projectRoot ?? "project"}]`;
      console.log(`  • ${item.name}  [${item.formatLabel}] ${scope}`);
      if (item.description) console.log(`      ${item.description}`);
      console.log(`      ${item.path}\n`);
    }
  }

  if (result.issues.length > 0) {
    console.log(`${result.issues.length} path(s) skipped due to errors (permissions etc.) — this is fine.`);
    if (verbose) {
      for (const issue of result.issues) {
        console.log(`  ! ${issue.path}\n    ${issue.message}`);
      }
    } else {
      console.log(`  Run with --verbose to see which paths.`);
    }
  }
}

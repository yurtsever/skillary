#!/usr/bin/env node
/**
 * Copy the Next.js static export (apps/web/out) into dist/ui so the published
 * tarball carries the web UI alongside the bundled CLI.
 *
 * Hand-rolled recursion rather than `cp -r` (not portable) or `fs.cp`
 * (still flagged experimental on the Node 20 baseline this package targets).
 */
import { copyFile, mkdir, readdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(pkgRoot, "../../apps/web/out");
const target = resolve(pkgRoot, "dist/ui");

async function copyDir(from, to) {
  await mkdir(to, { recursive: true });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    const src = join(from, entry.name);
    const dest = join(to, entry.name);
    if (entry.isDirectory()) await copyDir(src, dest);
    else if (entry.isFile()) await copyFile(src, dest);
    // symlinks and specials are not something a static export produces
  }
}

try {
  await readdir(source);
} catch {
  console.error(
    `copy-ui: ${source} does not exist — build apps/web first ` +
      `(turbo wires this up via the cli#build dependency).`
  );
  process.exit(1);
}

await rm(target, { recursive: true, force: true });
await copyDir(source, target);
console.log(`copy-ui: ${source} -> ${target}`);

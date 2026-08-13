import { defineConfig } from "tsup";

/**
 * The CLI ships as a single, dependency-free file so `npx skillary` works
 * without npm having to resolve anything. `noExternal` pulls every
 * @skillary/* workspace package and hono into the bundle; node builtins stay
 * external.
 *
 * Because they are bundled, those packages live in devDependencies — the
 * published package.json must declare no runtime dependencies at all.
 */
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node20",
  clean: true,
  noExternal: [/^@skillary\//, "hono"],
});

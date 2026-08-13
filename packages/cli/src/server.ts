import { readFile, stat } from "node:fs/promises";
import type { Server } from "node:http";
import { dirname, extname, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { scan, type ScanResult } from "@skillary/core";
import { allAdapters } from "./adapters.js";
import { listen } from "./node-server.js";
import { openInBrowser, openInEditor } from "./open.js";

/**
 * 127.0.0.1, never 0.0.0.0. skillary indexes the contents of a developer's
 * home directory; binding to a wildcard address would expose that to
 * everyone on the coffee-shop wifi.
 */
const HOST = "127.0.0.1";
const DEFAULT_PORT = 4820;
const PORT_ATTEMPTS = 20;

/** The Next.js static export, copied here by the build. */
const UI_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "ui");

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".map": "application/json; charset=utf-8",
};

export interface ServeOptions {
  /** Roots to scan when the request does not specify any. */
  roots?: string[];
  /** First port to try. Later ports are used if this one is taken. */
  port?: number;
  /** Open the UI in the default browser once the server is up. */
  open?: boolean;
}

/**
 * Resolve a URL pathname to a file inside UI_DIR, or null.
 *
 * Containment is enforced on the *resolved* path, so `..`, encoded slashes
 * and absolute-looking pathnames can never escape the export directory.
 */
async function resolveStaticFile(pathname: string): Promise<string | null> {
  const target = resolve(UI_DIR, "." + normalize(pathname));
  if (target !== UI_DIR && !target.startsWith(UI_DIR + sep)) return null;

  const candidates = pathname.endsWith("/")
    ? [resolve(target, "index.html")]
    : [target, `${target}.html`, resolve(target, "index.html")];

  for (const candidate of candidates) {
    if (candidate !== UI_DIR && !candidate.startsWith(UI_DIR + sep)) continue;
    try {
      const info = await stat(candidate);
      if (info.isFile()) return candidate;
    } catch {
      // next candidate
    }
  }
  return null;
}

function parseRoots(values: string[] | undefined): string[] {
  return (values ?? [])
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

export function createApp(options: ServeOptions = {}): Hono {
  const app = new Hono();

  /**
   * The allow-list for POST /api/open. Only paths the scanner itself
   * produced are openable — the endpoint can never be talked into launching
   * an editor on an arbitrary file.
   */
  let openablePaths = new Set<string>();

  app.get("/api/scan", async (c) => {
    const requested = parseRoots(c.req.queries("roots"));
    const roots = requested.length > 0 ? requested : (options.roots ?? []);

    const result: ScanResult = await scan(allAdapters(), {
      roots: roots.length > 0 ? roots : undefined,
    });

    openablePaths = new Set(result.items.map((item) => item.path));
    return c.json(result);
  });

  app.post("/api/open", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "expected a JSON body" }, 400);
    }

    const path = (body as { path?: unknown } | null)?.path;
    if (typeof path !== "string" || path.length === 0) {
      return c.json({ error: "expected { path: string }" }, 400);
    }
    if (!openablePaths.has(path)) {
      return c.json({ error: "path is not part of the latest scan result" }, 403);
    }

    try {
      const via = await openInEditor(path);
      return c.json({ ok: true, via });
    } catch (err) {
      return c.json({ error: `could not open an editor: ${String(err)}` }, 500);
    }
  });

  app.all("/api/*", (c) => c.json({ error: "no such endpoint" }, 404));

  app.get("*", async (c) => {
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(c.req.url).pathname);
    } catch {
      return c.text("bad request", 400);
    }

    // Unknown routes fall back to index.html so the SPA can render them.
    const file = (await resolveStaticFile(pathname)) ?? (await resolveStaticFile("/index.html"));
    if (!file) {
      return c.text(
        "skillary: the web UI was not bundled with this install.\n" +
          "Run `bun run build` from the repo root, or use `skillary scan` instead.\n",
        500
      );
    }

    const body = await readFile(file);
    const type = MIME_TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";
    // Hashed assets are immutable; HTML must never be cached or a rebuilt UI
    // would keep serving the old bundle.
    const cacheControl = pathname.startsWith("/_next/static/")
      ? "public, max-age=31536000, immutable"
      : "no-store";
    return new Response(new Uint8Array(body), {
      status: 200,
      headers: { "content-type": type, "cache-control": cacheControl },
    });
  });

  return app;
}

export async function startServer(options: ServeOptions = {}): Promise<{ server: Server; url: string }> {
  const app = createApp(options);
  const firstPort = options.port ?? DEFAULT_PORT;

  let handle: { server: Server; port: number } | null = null;
  let lastError: unknown;
  for (let offset = 0; offset < PORT_ATTEMPTS; offset++) {
    try {
      handle = await listen(app.fetch, HOST, firstPort + offset);
      break;
    } catch (err) {
      lastError = err;
      if ((err as NodeJS.ErrnoException).code !== "EADDRINUSE") throw err;
    }
  }
  if (!handle) {
    throw new Error(
      `no free port in ${firstPort}–${firstPort + PORT_ATTEMPTS - 1} (${String(lastError)})`
    );
  }

  const url = `http://${HOST}:${handle.port}`;
  console.log(`\nskillary — your library is at ${url}`);
  console.log(`  scanning: ${options.roots?.length ? options.roots.join(", ") : "your home directory"}`);
  console.log(`  press Ctrl+C to stop\n`);

  if (options.open !== false) {
    try {
      await openInBrowser(url);
    } catch {
      console.log("  (could not open a browser automatically — open the URL above)\n");
    }
  }

  return { server: handle.server, url };
}

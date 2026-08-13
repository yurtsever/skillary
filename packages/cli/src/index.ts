#!/usr/bin/env node
/**
 * skillary CLI.
 *
 *   skillary [paths...]           start the local web UI and open a browser
 *   skillary scan [paths...]      print what is on this machine and exit
 *
 * Everything stays on the machine it runs on: the server binds to 127.0.0.1
 * and nothing is ever written or uploaded.
 */
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runScanCommand } from "./scan-command.js";
import { startServer } from "./server.js";

const HELP = `
skillary — a local library for your AI skills and instruction files

Usage
  skillary [paths...]          Start the local web UI (default: your home directory)
  skillary scan [paths...]     Print everything that was found and exit

Options
  --no-open                    Start the server without opening a browser
  --port <number>              First port to try (default: 4820)
  --verbose                    (scan) list paths that were skipped
  -h, --help                   Show this help
  -v, --version                Show the version

The server binds to 127.0.0.1 only. skillary never writes to your files —
the single action it can take is opening one in your editor.
`;

async function readVersion(): Promise<string> {
  try {
    const pkgPath = resolve(dirname(fileURLToPath(import.meta.url)), "../package.json");
    const pkg: unknown = JSON.parse(await readFile(pkgPath, "utf8"));
    const version = (pkg as { version?: unknown }).version;
    return typeof version === "string" ? version : "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Split argv into scan roots and options. `--port` consumes the token after
 * it, which must not then be mistaken for a directory to scan.
 */
function parseServeArgs(args: string[]): { roots: string[]; port?: number } {
  const roots: string[] = [];
  let port: number | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--port") {
      const raw = args[++i];
      const value = Number(raw);
      if (!Number.isInteger(value) || value < 1 || value > 65535) {
        console.error(`skillary: --port expects a number between 1 and 65535, got "${raw ?? ""}"`);
        process.exit(1);
      }
      port = value;
    } else if (!arg.startsWith("--")) {
      roots.push(arg);
    }
  }

  return { roots, port };
}

const argv = process.argv.slice(2);

if (argv.includes("--help") || argv.includes("-h")) {
  console.log(HELP);
  process.exit(0);
}

if (argv.includes("--version") || argv.includes("-v")) {
  console.log(await readVersion());
  process.exit(0);
}

if (argv[0] === "scan") {
  await runScanCommand(argv.slice(1));
} else {
  const { roots, port } = parseServeArgs(argv);

  await startServer({
    roots,
    port,
    // --serve-only is accepted as an alias because it reads well next to
    // `next dev` when working on the UI itself.
    open: !argv.includes("--no-open") && !argv.includes("--serve-only"),
  });
}

import { spawn } from "node:child_process";

/**
 * Launching external programs is the one place this tool leaves its sandbox,
 * so every call site here uses spawn with an explicit argument array —
 * never a shell string. A path containing spaces, quotes or `;` is passed
 * through as one opaque argv entry and can never be re-interpreted as code.
 */
function spawnDetached(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { detached: true, stdio: "ignore" });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

/** The platform's "open this with whatever is registered" command. */
function osOpenCommand(target: string): [string, string[]] {
  switch (process.platform) {
    case "darwin":
      return ["open", [target]];
    case "win32":
      // The empty string is `start`'s title argument — without it a quoted
      // path would be swallowed as the window title.
      return ["cmd", ["/c", "start", "", target]];
    default:
      return ["xdg-open", [target]];
  }
}

export async function openInBrowser(url: string): Promise<void> {
  const [command, args] = osOpenCommand(url);
  await spawnDetached(command, args);
}

/**
 * Open a file for the user: $VISUAL/$EDITOR if configured, else VS Code,
 * else whatever the OS has registered for the file type.
 *
 * Returns the command that was used, for the log line.
 */
export async function openInEditor(filePath: string): Promise<string> {
  const configured = (process.env.VISUAL ?? process.env.EDITOR)?.trim();
  if (configured) {
    // $EDITOR may carry flags, e.g. "code -w" or "subl -n".
    const parts = configured.split(/\s+/);
    const bin = parts[0];
    if (bin) {
      await spawnDetached(bin, [...parts.slice(1), filePath]);
      return configured;
    }
  }

  try {
    await spawnDetached("code", [filePath]);
    return "code";
  } catch {
    // VS Code's CLI shim is not on PATH — fall through to the OS default.
  }

  const [command, args] = osOpenCommand(filePath);
  await spawnDetached(command, args);
  return command;
}

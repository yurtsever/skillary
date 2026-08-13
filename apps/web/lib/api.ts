/**
 * Wire format of the local skillary server.
 *
 * These mirror `@skillary/core`'s `ScanResult`/`DiscoveredItem`, deliberately
 * re-declared rather than imported: the UI talks to the server over HTTP and
 * only ever sees JSON, so the DTO is the honest boundary — and it keeps a
 * browser bundle from depending on a node-only package.
 */
export interface DiscoveredItem {
  id: string
  format: string
  formatLabel: string
  name: string
  description?: string
  path: string
  scope: "global" | "project"
  projectRoot?: string
  content: string
  metadata?: Record<string, unknown>
}

export interface ScanIssue {
  path: string
  adapter?: string
  message: string
}

export interface ScanResult {
  items: DiscoveredItem[]
  issues: ScanIssue[]
  scannedRoots: string[]
  durationMs: number
}

/**
 * The UI and the API are served by the same Hono process, so the origin is
 * whatever the page was loaded from. In `next dev` that is localhost:3000 and
 * next.config.ts rewrites /api/* onto the CLI server.
 */
function apiUrl(path: string): string {
  const origin = typeof window === "undefined" ? "" : window.location.origin
  return `${origin}${path}`
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json()
    const message = (body as { error?: unknown } | null)?.error
    if (typeof message === "string") return message
  } catch {
    // fall through to the status line
  }
  return `${response.status} ${response.statusText}`
}

export async function fetchScan(roots?: string[]): Promise<ScanResult> {
  const query =
    roots && roots.length > 0
      ? `?${roots.map((root) => `roots=${encodeURIComponent(root)}`).join("&")}`
      : ""
  const response = await fetch(apiUrl(`/api/scan${query}`))
  if (!response.ok) throw new Error(await errorMessage(response))
  return (await response.json()) as ScanResult
}

/**
 * The only write-ish action in the whole product: ask the local server to
 * open a file in the user's editor. The server independently verifies the
 * path against its own last scan result — this call cannot smuggle one in.
 */
export async function requestOpen(path: string): Promise<void> {
  const response = await fetch(apiUrl("/api/open"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path }),
  })
  if (!response.ok) throw new Error(await errorMessage(response))
}

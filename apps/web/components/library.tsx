"use client"

import * as React from "react"
import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { Badge } from "@/components/badge"
import { Markdown } from "@/components/markdown"
import { fetchScan, requestOpen, type DiscoveredItem, type ScanResult } from "@/lib/api"
import { displayMetadata, stripFrontmatter } from "@/lib/content"

type Status = "loading" | "ready" | "error"
type Scope = DiscoveredItem["scope"]

const SCOPES: Scope[] = ["global", "project"]

/** Last path segment of the project root — that is what people call a project. */
function projectName(item: DiscoveredItem): string | undefined {
  if (!item.projectRoot) return undefined
  const parts = item.projectRoot.split(/[/\\]/).filter(Boolean)
  return parts[parts.length - 1]
}

function formatMetaValue(value: unknown): string {
  if (value === null || value === undefined) return "—"
  if (Array.isArray(value)) {
    return value.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(", ")
  }
  if (typeof value === "object") return JSON.stringify(value)
  return String(value)
}

function Chip({
  active,
  className,
  ...props
}: React.ComponentProps<"button"> & { active: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "focus-visible:ring-ring/40 border px-2 py-1 text-[10px] font-semibold tracking-widest uppercase transition-colors outline-none focus-visible:ring-2",
        active
          ? "border-transparent bg-primary text-primary-foreground"
          : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export function Library() {
  const [result, setResult] = React.useState<ScanResult | null>(null)
  const [status, setStatus] = React.useState<Status>("loading")
  const [error, setError] = React.useState<string | null>(null)

  const [query, setQuery] = React.useState("")
  // Empty selection means "no filter", which is friendlier than pre-checking
  // every box and makes the reset affordance obvious.
  const [formats, setFormats] = React.useState<string[]>([])
  const [scopes, setScopes] = React.useState<Scope[]>([])
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  // Tagged with the path it belongs to, so narrowing the filter onto a
  // different item drops a stale message without an effect to clear it.
  const [openError, setOpenError] = React.useState<{ path: string; message: string } | null>(null)

  const load = React.useCallback(async () => {
    setStatus("loading")
    setError(null)
    try {
      setResult(await fetchScan())
      setStatus("ready")
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setStatus("error")
    }
  }, [])

  React.useEffect(() => {
    // Fetch on mount. `load` flips status to "loading" synchronously, which
    // the lint rule flags — here that is exactly the intent and the value is
    // already "loading", so no cascading render happens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  const availableFormats = React.useMemo(() => {
    const seen = new Map<string, { format: string; label: string; count: number }>()
    for (const item of result?.items ?? []) {
      const entry = seen.get(item.format)
      if (entry) entry.count++
      else seen.set(item.format, { format: item.format, label: item.formatLabel, count: 1 })
    }
    return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label))
  }, [result])

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (result?.items ?? []).filter((item) => {
      if (formats.length > 0 && !formats.includes(item.format)) return false
      if (scopes.length > 0 && !scopes.includes(item.scope)) return false
      if (needle.length === 0) return true
      return (
        item.name.toLowerCase().includes(needle) ||
        (item.description?.toLowerCase().includes(needle) ?? false) ||
        item.content.toLowerCase().includes(needle)
      )
    })
  }, [result, query, formats, scopes])

  // Selection is derived, not stored: `selectedId` records what the user
  // clicked, and anything else falls back to the first visible row. Computing
  // it during render means filters can narrow and widen without an effect
  // chasing the list.
  const selected = React.useMemo(
    () => filtered.find((item) => item.id === selectedId) ?? filtered[0] ?? null,
    [filtered, selectedId]
  )

  const body = React.useMemo(
    () => (selected ? stripFrontmatter(selected.content).trim() : ""),
    [selected]
  )
  const metadata = React.useMemo(() => displayMetadata(selected?.metadata), [selected])

  const toggleFormat = (format: string) =>
    setFormats((current) =>
      current.includes(format) ? current.filter((f) => f !== format) : [...current, format]
    )

  const toggleScope = (scope: Scope) =>
    setScopes((current) =>
      current.includes(scope) ? current.filter((s) => s !== scope) : [...current, scope]
    )

  const open = async (path: string) => {
    setOpenError(null)
    try {
      await requestOpen(path)
    } catch (err) {
      setOpenError({ path, message: err instanceof Error ? err.message : String(err) })
    }
  }

  if (status === "error") {
    return (
      <main className="flex h-svh flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="font-heading text-lg font-semibold">Can&apos;t reach the skillary server</h1>
        <p className="text-muted-foreground max-w-md font-sans text-sm">
          The page loaded but <code className="font-mono">/api/scan</code> did not answer. If you
          closed the terminal, start it again with <code className="font-mono">npx skillary</code>.
        </p>
        {error && (
          <p className="text-muted-foreground border-border max-w-md border px-3 py-2 font-mono text-xs break-all">
            {error}
          </p>
        )}
        <Button size="sm" variant="outline" onClick={() => void load()}>
          Try again
        </Button>
      </main>
    )
  }

  const hasResult = result !== null

  return (
    <main className="flex h-svh flex-col">
      <header className="border-border flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3">
        <h1 className="font-heading text-sm font-semibold tracking-[0.2em] uppercase">skillary</h1>
        <p className="text-muted-foreground text-xs">
          {status === "loading" && !hasResult
            ? "scanning…"
            : result
              ? [
                  `${result.items.length} item${result.items.length === 1 ? "" : "s"}`,
                  `${result.durationMs} ms`,
                  `${result.scannedRoots.length} root${result.scannedRoots.length === 1 ? "" : "s"}`,
                  result.issues.length > 0 ? `${result.issues.length} skipped` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : null}
        </p>
        <Button
          size="xs"
          variant="outline"
          className="ml-auto"
          disabled={status === "loading"}
          onClick={() => void load()}
        >
          {status === "loading" ? "Scanning…" : "Rescan"}
        </Button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside className="border-border flex max-h-[45vh] min-h-0 flex-col border-b md:max-h-none md:w-80 md:shrink-0 md:border-r md:border-b-0 lg:w-96">
          <div className="border-border shrink-0 space-y-2 border-b px-4 py-3">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, description, content…"
              aria-label="Search"
              className="border-border bg-background placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/30 h-9 w-full border px-2 text-xs outline-none focus-visible:ring-2"
            />

            {(availableFormats.length > 1 || formats.length > 0) && (
              <div className="flex flex-wrap gap-1">
                {availableFormats.map(({ format, label, count }) => (
                  <Chip
                    key={format}
                    active={formats.includes(format)}
                    onClick={() => toggleFormat(format)}
                  >
                    {label} <span className="opacity-60">{count}</span>
                  </Chip>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-1">
              {SCOPES.map((scope) => (
                <Chip key={scope} active={scopes.includes(scope)} onClick={() => toggleScope(scope)}>
                  {scope}
                </Chip>
              ))}
            </div>
          </div>

          <ul className="min-h-0 flex-1 overflow-y-auto">
            {filtered.map((item) => {
              const project = projectName(item)
              const isSelected = item.id === selected?.id
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    aria-current={isSelected}
                    className={cn(
                      "border-border w-full border-b px-4 py-3 text-left transition-colors outline-none",
                      isSelected ? "bg-muted" : "hover:bg-muted/50 focus-visible:bg-muted/50"
                    )}
                  >
                    <span className="block truncate text-sm font-medium">{item.name}</span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-1">
                      <Badge variant="outline">{item.formatLabel}</Badge>
                      <Badge variant={item.scope === "global" ? "accent" : "default"}>
                        {item.scope}
                      </Badge>
                      {project && (
                        <span className="text-muted-foreground min-w-0 truncate text-[11px]">
                          {project}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}

            {filtered.length === 0 && status !== "loading" && (
              <li className="px-4 py-8">
                {result && result.items.length > 0 ? (
                  <p className="text-muted-foreground font-sans text-sm">
                    Nothing matches these filters.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">No items found</p>
                    <p className="text-muted-foreground font-sans text-xs leading-relaxed">
                      Nothing was discovered in the scanned roots. Run{" "}
                      <code className="font-mono">skillary scan --verbose</code> in a terminal to
                      see which paths were skipped and why.
                    </p>
                  </div>
                )}
              </li>
            )}
          </ul>
        </aside>

        <section className="min-h-0 flex-1 overflow-y-auto">
          {selected ? (
            <article className="mx-auto max-w-3xl px-6 py-6">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline">{selected.formatLabel}</Badge>
                <Badge variant={selected.scope === "global" ? "accent" : "default"}>
                  {selected.scope}
                </Badge>
                {projectName(selected) && <Badge>{projectName(selected)}</Badge>}
              </div>

              <h2 className="font-heading mt-3 text-2xl font-semibold break-words">
                {selected.name}
              </h2>

              {selected.description && (
                <p className="text-muted-foreground mt-2 font-sans text-sm leading-relaxed">
                  {selected.description}
                </p>
              )}

              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => void open(selected.path)}
                  title="Open in your editor"
                  className="border-border hover:bg-muted focus-visible:ring-ring/40 group w-full border px-3 py-2 text-left font-mono text-xs break-all transition-colors outline-none focus-visible:ring-2"
                >
                  {selected.path}
                  <span className="text-muted-foreground group-hover:text-foreground mt-1 block text-[10px] tracking-widest uppercase">
                    Open in editor
                  </span>
                </button>
                {openError?.path === selected.path && (
                  <p className="text-destructive mt-2 font-sans text-xs">{openError.message}</p>
                )}
              </div>

              {metadata.length > 0 && (
                <dl className="border-border mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border p-3 text-xs">
                  {metadata.map(([key, value]) => (
                    <React.Fragment key={key}>
                      <dt className="text-muted-foreground tracking-widest uppercase">{key}</dt>
                      <dd className="min-w-0 break-words">{formatMetaValue(value)}</dd>
                    </React.Fragment>
                  ))}
                </dl>
              )}

              <hr className="border-border my-6" />

              {body.length > 0 ? (
                <Markdown>{body}</Markdown>
              ) : (
                <p className="text-muted-foreground font-sans text-sm">
                  This file has no content beyond its frontmatter.
                </p>
              )}
            </article>
          ) : (
            <div className="flex h-full items-center justify-center px-6 py-16">
              <p className="text-muted-foreground font-sans text-sm">
                {status === "loading" ? "Scanning your machine…" : "Select an item to read it."}
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}

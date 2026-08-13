"use client"

import ReactMarkdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"

/**
 * Skill files come from wherever the user has been cloning repos, so they are
 * untrusted input. react-markdown builds a React tree instead of setting
 * innerHTML, and raw HTML in the source stays inert because rehype-raw is
 * deliberately not installed.
 */
const components: Components = {
  h1: ({ ...props }) => (
    <h1 className="font-heading mt-8 mb-3 text-xl font-semibold first:mt-0" {...props} />
  ),
  h2: ({ ...props }) => (
    <h2 className="font-heading mt-8 mb-3 text-base font-semibold first:mt-0" {...props} />
  ),
  h3: ({ ...props }) => (
    <h3 className="font-heading mt-6 mb-2 text-sm font-semibold first:mt-0" {...props} />
  ),
  h4: ({ ...props }) => (
    <h4 className="font-heading text-muted-foreground mt-6 mb-2 text-sm font-semibold first:mt-0" {...props} />
  ),
  p: ({ ...props }) => <p className="my-3 leading-relaxed" {...props} />,
  ul: ({ ...props }) => <ul className="my-3 list-disc space-y-1 pl-5" {...props} />,
  ol: ({ ...props }) => <ol className="my-3 list-decimal space-y-1 pl-5" {...props} />,
  li: ({ ...props }) => <li className="leading-relaxed" {...props} />,
  a: ({ ...props }) => (
    <a
      className="text-foreground underline underline-offset-4 hover:no-underline"
      target="_blank"
      rel="noreferrer noopener"
      {...props}
    />
  ),
  blockquote: ({ ...props }) => (
    <blockquote className="border-border text-muted-foreground my-4 border-l-2 pl-4 italic" {...props} />
  ),
  hr: ({ ...props }) => <hr className="border-border my-6" {...props} />,
  pre: ({ ...props }) => (
    <pre
      className="bg-muted/60 border-border my-4 overflow-x-auto border p-3 font-mono text-xs [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-inherit"
      {...props}
    />
  ),
  code: ({ ...props }) => (
    <code className="bg-muted border-border/60 border px-1 py-0.5 font-mono text-[0.85em]" {...props} />
  ),
  table: ({ ...props }) => (
    <div className="my-4 overflow-x-auto">
      <table className="w-full border-collapse text-xs" {...props} />
    </div>
  ),
  th: ({ ...props }) => (
    <th className="border-border border px-2 py-1 text-left font-semibold" {...props} />
  ),
  td: ({ ...props }) => <td className="border-border border px-2 py-1 align-top" {...props} />,
  img: ({ ...props }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="my-4 max-w-full" alt="" {...props} />
  ),
}

export function Markdown({ children }: { children: string }) {
  return (
    <div className="font-sans text-sm">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  )
}

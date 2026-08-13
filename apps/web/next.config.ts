import type { NextConfig } from "next"

/**
 * This app is not deployed anywhere — it is exported to static files that get
 * copied into the `skillary` npm package, and served by the CLI's local Hono
 * server together with the /api routes.
 *
 * `output: 'export'` and `rewrites` are mutually exclusive (Next errors on
 * unsupported features in dev when export is on), so the two modes are split
 * by environment:
 *
 *   production   export to out/, API is same-origin — no rewrite needed
 *   development  `next dev` proxies /api/* to a server started with
 *                `skillary --no-open`, so the UI can be hot-reloaded against
 *                real scan data
 */
const isProduction = process.env.NODE_ENV === "production"

const nextConfig: NextConfig = {
  transpilePackages: ["@workspace/ui"],
  ...(isProduction
    ? { output: "export" as const, images: { unoptimized: true } }
    : {
        async rewrites() {
          return [
            {
              source: "/api/:path*",
              destination: "http://127.0.0.1:4820/api/:path*",
            },
          ]
        },
      }),
}

export default nextConfig

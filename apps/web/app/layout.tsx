import type { Metadata } from "next"

import "@workspace/ui/globals.css"
import "./fonts.css"
import { ThemeProvider } from "@/components/theme-provider"

export const metadata: Metadata = {
  title: "skillary",
  description:
    "A local library for all your AI skills and instruction files. Read-only, local-first, nothing leaves your machine.",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning className="font-mono antialiased">
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  )
}

import { cn } from "@workspace/ui/lib/utils"

type BadgeVariant = "default" | "outline" | "accent"

const VARIANTS: Record<BadgeVariant, string> = {
  default: "border-border bg-muted text-muted-foreground",
  outline: "border-border/70 text-muted-foreground",
  accent: "border-transparent bg-primary text-primary-foreground",
}

function Badge({
  variant = "default",
  className,
  ...props
}: React.ComponentProps<"span"> & { variant?: BadgeVariant }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center border px-1.5 py-0.5 text-[10px] font-semibold tracking-widest whitespace-nowrap uppercase",
        VARIANTS[variant],
        className
      )}
      {...props}
    />
  )
}

export { Badge }

import { cn } from "@/lib/utils"
import type { Commitment, Priority, Source } from "@/types/commitment"

/** Priority reads as one dot scale: only critical and high carry color. */
const priorityDot: Record<Priority, string> = {
  critical: "bg-destructive",
  high: "bg-signal",
  medium: "bg-muted-foreground",
  low: "bg-muted-foreground/40",
}

const priorityLabel: Record<Priority, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
}

export function PriorityDot({
  priority,
  withLabel = false,
  className,
}: {
  priority: Priority
  withLabel?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-xs text-muted-foreground",
        className
      )}
    >
      <span
        aria-hidden
        className={cn("size-1.5 shrink-0 rounded-full", priorityDot[priority])}
      />
      {withLabel ? priorityLabel[priority] : <span className="sr-only">{priorityLabel[priority]} priority</span>}
    </span>
  )
}

/** Signature detail: every commitment says where it was captured from. */
const sourceLabel: Record<Source, string> = {
  manual: "added by hand",
  text: "from a message",
  discord: "from Discord",
  slack: "from Slack",
  meeting: "from a meeting",
  voice: "from a voice note",
  image: "from an image",
  pdf: "from a PDF",
}

export function sourceText(source: Source | null | undefined) {
  return source ? sourceLabel[source] ?? "captured" : "captured"
}

function startOfDay(date: Date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

export function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
}

export function formatDay(iso: string) {
  const target = startOfDay(new Date(iso)).getTime()
  const today = startOfDay(new Date()).getTime()
  const day = 24 * 60 * 60 * 1000

  if (target === today) return "Today"
  if (target === today + day) return "Tomorrow"
  if (target === today - day) return "Yesterday"

  return new Date(iso).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  })
}

/** "in 3h 20m", "in 2 days", "4h overdue" */
export function formatRelative(iso: string, now = new Date()) {
  const diff = new Date(iso).getTime() - now.getTime()
  const abs = Math.abs(diff)
  const minutes = Math.round(abs / 60000)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)

  let span: string
  if (days >= 2) span = `${days} days`
  else if (hours >= 1) span = `${hours}h ${minutes % 60}m`
  else span = `${Math.max(minutes, 1)}m`

  return diff >= 0 ? `in ${span}` : `${span} overdue`
}

export function isOpen(c: Commitment) {
  return c.status !== "completed" && c.status !== "cancelled"
}

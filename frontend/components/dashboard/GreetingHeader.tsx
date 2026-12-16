"use client"

import type { Commitment } from "@/types/commitment"
import { isOpen } from "@/components/commitments/meta"

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** Page title names the day; the line under it says what the day holds. */
export function GreetingHeader({ commitments = [] }: { commitments?: Commitment[] }) {
  const now = new Date()
  const weekday = now.toLocaleDateString("en-US", { weekday: "long" })
  const date = now.toLocaleDateString("en-US", { month: "long", day: "numeric" })

  const open = commitments.filter(isOpen)
  const dueToday = open.filter((c) => c.deadline && sameDay(new Date(c.deadline), now)).length
  const overdue = open.filter((c) => c.deadline && new Date(c.deadline) < now).length

  const parts = [
    `${open.length} open`,
    `${dueToday} due today`,
    ...(overdue > 0 ? [`${overdue} overdue`] : []),
  ]

  return (
    <header className="space-y-2">
      <h1 className="text-3xl font-medium tracking-[-0.02em] text-foreground md:text-4xl">
        {weekday}, <span className="text-muted-foreground">{date}</span>
      </h1>
      <p className="font-mono text-[13px] text-muted-foreground tabular">
        {parts.join("  ·  ")}
      </p>
    </header>
  )
}

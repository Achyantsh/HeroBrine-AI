"use client"

import type { AnalyticsData } from "@/lib/analytics"

interface WeeklySummaryCardsProps {
  analytics: AnalyticsData | null
  loading: boolean
}

/** Renders four stat cards straight into the parent grid. */
export function WeeklySummaryCards({ analytics }: WeeklySummaryCardsProps) {
  const a = analytics ?? { completed: 0, pending: 0, overdue: 0, highPriorityCount: 0, total: 0 }
  const of = (n: number) => (a.total ? `${Math.round((n / a.total) * 100)}% of total` : "–")

  const stats = [
    { label: "Completed", value: a.completed, note: of(a.completed) },
    { label: "Pending", value: a.pending, note: of(a.pending) },
    { label: "Overdue", value: a.overdue, note: a.overdue ? "needs a new date" : "none missed", alert: a.overdue > 0 },
    { label: "High priority", value: a.highPriorityCount, note: of(a.highPriorityCount) },
  ]

  return (
    <>
      {stats.map((s) => (
        <div key={s.label} className="rounded-xl border border-border bg-card px-5 py-4">
          <p className="text-[13px] text-secondary-text">{s.label}</p>
          <p className="mt-2 text-[28px] font-medium leading-none tracking-[-0.01em] text-foreground tabular">
            {s.value}
          </p>
          <p className={"mt-3 font-mono text-xs " + (s.alert ? "text-destructive" : "text-muted-foreground")}>
            {s.note}
          </p>
        </div>
      ))}
    </>
  )
}

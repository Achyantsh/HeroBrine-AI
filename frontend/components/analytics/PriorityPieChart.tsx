"use client"

import type { AnalyticsData } from "@/lib/analytics"
import { PriorityDot } from "@/components/commitments/meta"
import type { Priority } from "@/types/commitment"

interface PriorityPieChartProps {
  analytics: AnalyticsData | null
  loading: boolean
}

const order: Priority[] = ["critical", "high", "medium", "low"]

/** Share of commitments by priority, as a ranked list with thin bars. */
export function PriorityPieChart({ analytics }: PriorityPieChartProps) {
  const data = analytics?.priorityDistribution ?? []
  const total = data.reduce((n, d) => n + d.value, 0) || 1
  const rows = order.map((p) => ({
    priority: p,
    value: data.find((d) => d.name.toLowerCase() === p)?.value ?? 0,
  }))

  return (
    <section className="flex flex-col rounded-2xl border border-border bg-card p-6">
      <h2 className="text-sm text-secondary-text">By priority</h2>

      {/* one stacked bar for the whole share */}
      <div className="mt-6 flex h-2 overflow-hidden rounded-full bg-raised">
        {rows.map((r) =>
          r.value ? (
            <div
              key={r.priority}
              className={
                r.priority === "critical"
                  ? "bg-destructive"
                  : r.priority === "high"
                    ? "bg-signal"
                    : r.priority === "medium"
                      ? "bg-muted-foreground"
                      : "bg-muted-foreground/40"
              }
              style={{ width: `${(r.value / total) * 100}%` }}
            />
          ) : null
        )}
      </div>

      <ul className="mt-6 flex-1 divide-y divide-border">
        {rows.map((r) => (
          <li key={r.priority} className="flex h-12 items-center justify-between">
            <PriorityDot priority={r.priority} withLabel className="text-sm text-foreground" />
            <span className="font-mono text-sm text-secondary-text tabular">
              {r.value}
              <span className="ml-3 inline-block w-10 text-right text-muted-foreground">
                {Math.round((r.value / total) * 100)}%
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

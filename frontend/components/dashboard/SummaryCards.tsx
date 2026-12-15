"use client"

import type { Commitment } from "@/types/commitment"

interface Stat {
  label: string
  value: number
  note: string
  emphasis?: boolean
}

function getStats(commitments: Commitment[]): Stat[] {
  const total = commitments.length
  const completed = commitments.filter((c) => c.status === "completed").length
  const pending = commitments.filter((c) => c.status === "pending").length
  const highPriority = commitments.filter(
    (c) => (c.priority === "high" || c.priority === "critical") && c.status !== "completed" && c.status !== "cancelled"
  ).length
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0)

  return [
    { label: "Total", value: total, note: "captured so far" },
    { label: "Completed", value: completed, note: `${pct(completed)}% of total` },
    { label: "Pending", value: pending, note: `${pct(pending)}% of total` },
    {
      label: "High priority",
      value: highPriority,
      note: "still open",
      emphasis: highPriority > 0,
    },
  ]
}

export function SummaryCards({ commitments }: { commitments: Commitment[] }) {
  const stats = getStats(commitments)

  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {stats.map((stat) => (
        <div key={stat.label} className="rounded-xl border border-border bg-card px-5 py-4">
          <dt className="text-[13px] text-secondary-text">{stat.label}</dt>
          <dd className="mt-2 text-[28px] font-medium leading-none tracking-[-0.01em] text-foreground tabular">
            {stat.value}
          </dd>
          <dd
            className={
              "mt-2 font-mono text-xs tabular " +
              (stat.emphasis ? "text-signal-ink" : "text-muted-foreground")
            }
          >
            {stat.note}
          </dd>
        </div>
      ))}
    </dl>
  )
}

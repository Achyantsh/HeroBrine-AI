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
    // one ledger strip, not four look-alike cards
    <dl className="grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-card lg:grid-cols-4">
      {stats.map((stat, i) => (
        <div
          key={stat.label}
          className={
            "grid grid-cols-[auto_1fr] items-center gap-x-3 px-5 py-4 " +
            (i % 2 ? "border-l border-border " : "") +
            (i >= 2 ? "border-t border-border lg:border-t-0 " : "") +
            (i === 2 ? "lg:border-l" : "")
          }
        >
          {/* dt first for valid <dl> order; the grid puts the figure on the left */}
          <dt className="col-start-2 text-[13px] text-secondary-text">{stat.label}</dt>
          <dd className="col-start-1 row-span-2 row-start-1 text-[28px] font-medium leading-none tracking-[-0.02em] text-foreground tabular">
            {stat.value}
          </dd>
          <dd
            className={
              "col-start-2 text-xs tabular " + (stat.emphasis ? "text-signal-ink" : "text-muted-foreground")
            }
          >
            {stat.note}
          </dd>
        </div>
      ))}
    </dl>
  )
}

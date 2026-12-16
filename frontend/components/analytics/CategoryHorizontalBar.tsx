"use client"

import type { AnalyticsData } from "@/lib/analytics"

interface CategoryHorizontalBarProps {
  analytics: AnalyticsData | null
  loading: boolean
}

/** Categories ranked, with thin bars. The leading one carries the accent. */
export function CategoryHorizontalBar({ analytics }: CategoryHorizontalBarProps) {
  const data = analytics?.categoryDistribution ?? []
  const max = Math.max(1, ...data.map((d) => d.count))

  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      <h2 className="text-sm text-secondary-text">By category</h2>
      <ul className="mt-6 space-y-4">
        {data.map((d, i) => (
          <li key={d.name}>
            <div className="flex items-baseline justify-between text-sm">
              <span className="capitalize text-foreground">{d.name}</span>
              <span className="font-mono text-xs text-muted-foreground tabular">{d.count}</span>
            </div>
            <div className="mt-2 h-1 rounded-full bg-raised">
              <div
                className={i === 0 ? "h-full rounded-full bg-signal" : "h-full rounded-full bg-muted-foreground/50"}
                style={{ width: `${(d.count / max) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

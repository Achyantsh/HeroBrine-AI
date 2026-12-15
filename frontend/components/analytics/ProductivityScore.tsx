"use client"

import type { AnalyticsData } from "@/lib/analytics"

interface ProductivityScoreProps {
  analytics: AnalyticsData | null
  loading: boolean
}

/** A single goal reads best as one progress bar. */
export function ProductivityScore({ analytics }: ProductivityScoreProps) {
  const score = analytics?.completionRate ?? 0
  const verdict = score >= 80 ? "on track" : score >= 50 ? "steady" : "below half"

  return (
    <div className="rounded-xl border border-border bg-card px-5 py-4">
      <p className="text-[13px] text-secondary-text">Completion rate</p>
      <p className="mt-2 text-[28px] font-medium leading-none tracking-[-0.01em] text-foreground tabular">
        {score}%
      </p>
      <div
        className="mt-3 h-1 rounded-full bg-raised"
        role="progressbar"
        aria-valuenow={score}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Completion rate"
      >
        <div className="h-full rounded-full bg-signal" style={{ width: `${score}%` }} />
      </div>
      <p className="mt-2 font-mono text-xs text-muted-foreground">{verdict}</p>
    </div>
  )
}

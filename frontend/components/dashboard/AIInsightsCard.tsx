"use client"

import { useMemo } from "react"
import { Handoff } from "@/components/ui/motion"
import { cn } from "@/lib/utils"
import type { Commitment } from "@/types/commitment"
import { computeAnalytics } from "@/lib/analytics"

function tone(text: string) {
  if (text.includes("overdue")) return "bg-destructive"
  if (text.includes("today") || text.includes("high priority")) return "bg-signal"
  return "bg-muted-foreground/50"
}

export function AIInsightsCard({
  commitments,
  loading,
}: {
  commitments: Commitment[]
  loading: boolean
}) {
  const insights = useMemo(
    () => (commitments.length ? computeAnalytics(commitments).insights : []),
    [commitments]
  )

  return (
    <section aria-labelledby="insights-title" className="rounded-2xl border border-border bg-card p-2">
      <div className="flex h-11 items-center px-3">
        <h2 id="insights-title" className="text-sm font-medium text-foreground">
          Insights
        </h2>
      </div>

      <Handoff
        loading={loading}
        skeleton={
          <div className="space-y-1 px-1 pb-1">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-10 rounded-lg bg-raised/60" />
            ))}
          </div>
        }
      >
        {insights.length === 0 ? (
          <p className="px-3 pb-4 text-sm text-muted-foreground">
            Insights appear once you have a few commitments
          </p>
        ) : (
          <ul className="divide-y divide-border px-3">
            {insights.map((text) => (
              <li key={text} className="flex items-start gap-3 py-3 text-[13px] leading-5 text-secondary-text">
                <span aria-hidden className={cn("mt-2 size-1.5 shrink-0 rounded-full", tone(text))} />
                {text}
              </li>
            ))}
          </ul>
        )}
      </Handoff>
    </section>
  )
}

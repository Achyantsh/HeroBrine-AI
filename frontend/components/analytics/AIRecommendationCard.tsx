"use client"

import { cn } from "@/lib/utils"
import type { AnalyticsData } from "@/lib/analytics"

interface AIRecommendationCardProps {
  analytics: AnalyticsData | null
  loading: boolean
}

function tone(text: string) {
  if (text.includes("overdue")) return "bg-destructive"
  if (text.includes("today") || text.includes("high priority")) return "bg-signal"
  return "bg-muted-foreground/50"
}

export function AIRecommendationCard({ analytics }: AIRecommendationCardProps) {
  const insights = analytics?.insights ?? []

  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      <h2 className="text-sm text-secondary-text">Insights</h2>
      {insights.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Insights appear once you have a few commitments
        </p>
      ) : (
        <ul className="mt-4 grid gap-x-8 md:grid-cols-2">
          {insights.map((text) => (
            <li
              key={text}
              className="flex items-start gap-3 border-t border-border py-3 text-[13px] leading-5 text-secondary-text"
            >
              <span aria-hidden className={cn("mt-2 size-1.5 shrink-0 rounded-full", tone(text))} />
              {text}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

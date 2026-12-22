"use client"

import { CalendarX2, Lightbulb, Repeat, TriangleAlert, type LucideIcon } from "lucide-react"

import { duration } from "@/components/planner/time"
import { cn } from "@/lib/utils"
import type { Plan } from "@/services/assistantService"

const insightIcon: Record<Plan["insights"][number]["kind"], LucideIcon> = {
  risk: TriangleAlert,
  conflict: CalendarX2,
  opportunity: Lightbulb,
  habit: Repeat,
}

/** What won't fit, what the planner noticed, and what waits for later. */
export function PlanNotes({ plan }: { plan: Plan }) {
  const title = (id: string) => plan.tasks[id]?.title ?? "A removed commitment"
  const lateToday = (id: string) => {
    const deadline = plan.tasks[id]?.deadline
    return deadline !== null && Date.parse(deadline ?? "") < Date.parse(plan.generated_at)
  }

  return (
    <aside className="space-y-8">
      {(plan.at_risk.length > 0 || plan.passed.length > 0) && (
        <section aria-labelledby="risk-title" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5">
          <h2 id="risk-title" className="text-sm font-medium text-foreground">
            Needs a decision
          </h2>
          <ul className="mt-3 space-y-3 text-[13px] leading-5 text-secondary-text">
            {plan.at_risk.map((r) => (
              <li key={r.commitment_id}>
                <span className="text-foreground">{title(r.commitment_id)}</span> is short by{" "}
                <span className="tabular">{duration(r.missing_minutes)}</span>
                {lateToday(r.commitment_id) ? " in these days." : " before its deadline."} Move it, shrink
                it, or make your days longer.
              </li>
            ))}
            {plan.passed.map((id) => (
              <li key={id}>
                <span className="text-foreground">{title(id)}</span> has already happened. Tick it off or
                give it a new time.
              </li>
            ))}
          </ul>
        </section>
      )}

      {plan.insights.length > 0 && (
        <section aria-labelledby="insights-title">
          <h2 id="insights-title" className="text-sm font-medium text-foreground">
            Worth knowing
          </h2>
          <ul className="mt-1 divide-y divide-border">
            {plan.insights.map((insight, i) => {
              const Icon = insightIcon[insight.kind]
              const serious = insight.kind === "risk" || insight.kind === "conflict"
              return (
                <li key={i} className="flex gap-3 py-4">
                  <Icon
                    aria-hidden
                    strokeWidth={1.5}
                    className={cn("mt-0.5 size-4 shrink-0", serious ? "text-signal-ink" : "text-muted-foreground")}
                  />
                  <div>
                    <p className="text-sm text-foreground">{insight.title}</p>
                    <p className="mt-1 text-[13px] leading-5 text-secondary-text">{insight.detail}</p>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {plan.later.length > 0 && (
        <section aria-labelledby="later-title">
          <h2 id="later-title" className="text-sm font-medium text-foreground">
            Left for later
          </h2>
          <ul className="mt-3 space-y-2 text-[13px] text-secondary-text">
            {plan.later.map((l) => (
              <li key={l.commitment_id} className="flex justify-between gap-4">
                <span className="min-w-0 truncate">{title(l.commitment_id)}</span>
                <span className="shrink-0 text-muted-foreground tabular">{duration(l.missing_minutes)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  )
}

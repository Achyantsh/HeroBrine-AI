"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { LayoutGroup, motion, useReducedMotion } from "framer-motion"
import { toast } from "sonner"

import { isOpen } from "@/components/commitments/meta"
import { DashboardLayout } from "@/components/layout/DashboardLayout"
import { PlanControls } from "@/components/planner/PlanControls"
import { PlanDay } from "@/components/planner/PlanDay"
import { PlanNotes } from "@/components/planner/PlanNotes"
import { PlanStage } from "@/components/planner/PlanStage"
import { dateIn, dayLabel, duration, minutesBetween } from "@/components/planner/time"
import { useCommitments } from "@/hooks/useCommitments"
import { cn } from "@/lib/utils"
import { errorText, plannerService, type Plan, type PlanSettings } from "@/services/assistantService"
import type { Commitment } from "@/types/commitment"

const DEFAULTS: PlanSettings = { days: 3, start_hour: 9, end_hour: 21, focus: "" }

/** Something was added, or a deadline moved, after the plan was made. */
function isOutdated(plan: Plan, open: Commitment[]) {
  return open.some((c) => {
    const task = plan.tasks[c.id]
    if (!task) return Date.parse(c.created_at) > Date.parse(plan.generated_at)
    return (c.deadline ? Date.parse(c.deadline) : null) !== (task.deadline ? Date.parse(task.deadline) : null)
  })
}

export default function AIPlannerPage() {
  const { commitments, loading: loadingCommitments, error, refresh } = useCommitments()
  const [plan, setPlan] = useState<Plan | null>(null)
  const [loadingPlan, setLoadingPlan] = useState(true)
  const [settings, setSettings] = useState(DEFAULTS)
  const [building, setBuilding] = useState(false)
  const [pickedDay, setPickedDay] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    plannerService
      .get()
      .then((saved) => {
        setPlan(saved)
        if (saved) setSettings(saved.settings)
      })
      .catch(() => toast.error("Couldn't load your last plan."))
      .finally(() => setLoadingPlan(false))
  }, [])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const open = useMemo(() => commitments.filter(isOpen), [commitments])
  const byId = useMemo(() => new Map(commitments.map((c) => [c.id, c])), [commitments])
  const loading = loadingCommitments || loadingPlan

  async function build() {
    setBuilding(true)
    try {
      const next = await plannerService.create({ ...settings, focus: settings.focus.trim() })
      setPlan(next)
      setPickedDay(null)
      setNow(Date.now())
    } catch (err) {
      toast.error(errorText(err, "Couldn't build a plan. Please try again."))
    } finally {
      setBuilding(false)
    }
  }

  const today = plan ? dateIn(now, plan.timezone) : ""
  const expired = plan !== null && plan.days[plan.days.length - 1].date < today
  const day = pickedDay ?? plan?.days.find((d) => d.date === today)?.date ?? plan?.days[0].date ?? ""

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-8 pb-8">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">AI Planner</h1>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            Decides what matters most and puts it in your free time, before each deadline.
          </p>
        </header>

        <PlanControls
          settings={settings}
          onChange={setSettings}
          onBuild={build}
          building={building}
          hasPlan={plan !== null}
          disabled={loading || open.length === 0}
        />

        <LayoutGroup>
          {loading ? (
            <div className="h-72 animate-pulse rounded-2xl bg-raised/60" />
          ) : building ? (
            <PlanStage commitments={open} />
          ) : !plan ? (
            <div className="rounded-2xl border border-dashed border-border px-6 py-14 text-center">
              {error ? (
                <p className="text-sm text-secondary-text">{error}</p>
              ) : open.length === 0 ? (
                <p className="text-sm text-secondary-text">
                  Nothing is open.{" "}
                  <Link
                    href="/commitments"
                    className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
                  >
                    Add a commitment
                  </Link>{" "}
                  and plan it here.
                </p>
              ) : (
                <p className="text-sm text-secondary-text">
                  {open.length} open {open.length === 1 ? "commitment is" : "commitments are"} ready to plan.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-8">
              <motion.div
                key={plan.generated_at}
                initial={reduceMotion ? false : { opacity: 0, filter: "blur(4px)" }}
                animate={{ opacity: 1, filter: "blur(0px)" }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              >
                <h2 className="max-w-3xl text-balance text-2xl font-medium leading-tight tracking-tight text-foreground md:text-3xl">
                  {plan.headline}
                </h2>
                <p className="mt-3 max-w-prose text-[15px] leading-6 text-secondary-text">{plan.summary}</p>
                {[
                  ...(expired
                    ? ["These days have passed. Rebuild the plan to continue."]
                    : isOutdated(plan, open)
                      ? ["Your commitments changed since this plan was made. Rebuild it to catch up."]
                      : []),
                  ...plan.warnings,
                ].map((note) => (
                  <p key={note} className="mt-3 text-sm text-signal-ink">
                    {note}
                  </p>
                ))}
              </motion.div>

              <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_20rem]">
                <div className="min-w-0 space-y-6">
                  <DayStrip plan={plan} selected={day} today={today} onSelect={setPickedDay} />
                  <PlanDay
                    key={`${plan.generated_at}-${day}`}
                    plan={plan}
                    blocks={plan.blocks.filter((b) => b.start.slice(0, 10) === day)}
                    commitments={byId}
                    now={now}
                    onRefresh={refresh}
                  />
                </div>
                <PlanNotes plan={plan} />
              </div>
            </div>
          )}
        </LayoutGroup>
      </div>
    </DashboardLayout>
  )
}

/** Pick a day; the bar shows how much of its free time the plan uses. */
function DayStrip({
  plan,
  selected,
  today,
  onSelect,
}: {
  plan: Plan
  selected: string
  today: string
  onSelect: (date: string) => void
}) {
  const reduceMotion = useReducedMotion()
  return (
    <div role="group" aria-label="Day" className="flex gap-2 overflow-x-auto pb-1">
      {plan.days.map(({ date, free_minutes }, i) => {
        const planned = plan.blocks
          .filter((b) => (b.kind === "work" || b.kind === "prep") && b.start.startsWith(date))
          .reduce((sum, b) => sum + minutesBetween(b.start, b.end), 0)
        const load = free_minutes ? Math.min(planned / free_minutes, 1) : 0
        const active = date === selected
        return (
          <button
            key={date}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(date)}
            className={cn(
              "min-w-32 flex-1 rounded-xl border px-3 py-3 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-ring",
              active ? "border-foreground/30 bg-card" : "border-border hover:bg-raised"
            )}
          >
            <span className="block text-sm text-foreground">
              {date === today ? "Today" : dayLabel(date, { weekday: "short", day: "numeric" })}
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground tabular">
              {planned ? `${duration(planned)} planned` : "Free"}
            </span>
            <span aria-hidden className="mt-2.5 block h-1 overflow-hidden rounded-full bg-raised">
              <motion.span
                key={plan.generated_at}
                className={cn("block h-full origin-left rounded-full", active ? "bg-signal" : "bg-muted-foreground")}
                initial={reduceMotion ? false : { scaleX: 0 }}
                animate={{ scaleX: load }}
                transition={{ duration: 0.7, delay: 0.3 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}
              />
            </span>
          </button>
        )
      })}
    </div>
  )
}

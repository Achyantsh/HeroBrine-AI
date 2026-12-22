"use client"

import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ChevronDown } from "lucide-react"

import { CompleteToggle } from "@/components/commitments/CompleteToggle"
import { PriorityDot } from "@/components/commitments/meta"
import { flightId } from "@/components/planner/PlanStage"
import { clock, duration, minutesBetween } from "@/components/planner/time"
import { cn } from "@/lib/utils"
import type { Plan, PlanBlock } from "@/services/assistantService"
import type { Commitment } from "@/types/commitment"

const ease = [0.22, 1, 0.36, 1] as const

interface PlanDayProps {
  plan: Plan
  blocks: PlanBlock[]
  commitments: Map<string, Commitment>
  now: number
  onRefresh: () => void
}

/** One day as an agenda: a block's height follows its length, and free stretches show as gaps. */
export function PlanDay({ plan, blocks, commitments, now, onRefresh }: PlanDayProps) {
  if (blocks.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border px-6 py-12 text-center">
        <p className="text-sm text-secondary-text">Nothing planned for this day</p>
        <p className="mt-1 text-sm text-muted-foreground">Keep it free, or add more days to your plan.</p>
      </div>
    )
  }

  const firstOf = new Set<string>()
  return (
    <ol className="space-y-1.5">
      {blocks.map((block, i) => {
        const gap = i > 0 ? minutesBetween(blocks[i - 1].end, block.start) : 0
        const cid = block.commitment_id
        const lands = cid !== null && !firstOf.has(cid)
        if (cid) firstOf.add(cid)
        return (
          <li key={block.id}>
            {gap >= 30 && (
              <p className="py-2 pl-20 text-xs text-muted-foreground tabular">{duration(gap)} free</p>
            )}
            <div className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-3">
              <time
                dateTime={block.start}
                className="pt-3.5 text-right text-xs text-muted-foreground tabular"
              >
                {clock(block.start, plan.timezone)}
              </time>
              <Block
                plan={plan}
                block={block}
                index={i}
                commitment={cid ? commitments.get(cid) : undefined}
                flight={lands && cid ? flightId(cid) : undefined}
                live={Date.parse(block.start) <= now && now < Date.parse(block.end)}
                onRefresh={onRefresh}
              />
            </div>
          </li>
        )
      })}
    </ol>
  )
}

function subtitle(plan: Plan, block: PlanBlock) {
  const length = duration(minutesBetween(block.start, block.end))
  const until = `until ${clock(block.end, plan.timezone)}`
  if (block.kind === "calendar") return `${length}, ${until} · Google Calendar`
  if (block.kind === "fixed") return `${length}, ${until} · set time`
  const part = block.parts > 1 ? ` · part ${block.part} of ${block.parts}` : ""
  return `${length}, ${until}${part}`
}

function Block({
  plan,
  block,
  index,
  commitment,
  flight,
  live,
  onRefresh,
}: {
  plan: Plan
  block: PlanBlock
  index: number
  commitment?: Commitment
  flight?: string
  live: boolean
  onRefresh: () => void
}) {
  const reduceMotion = useReducedMotion()
  const [open, setOpen] = useState(false)
  const task = block.commitment_id ? plan.tasks[block.commitment_id] : undefined
  const done = commitment?.status === "completed" || commitment?.status === "cancelled"
  const quiet = block.kind === "calendar"
  const title = block.kind === "prep" ? `Prepare: ${block.title}` : block.title
  const minutes = minutesBetween(block.start, block.end)

  return (
    <motion.div
      layoutId={reduceMotion ? undefined : flight}
      initial={flight || reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        layout: { type: "spring", stiffness: 210, damping: 26, delay: Math.min(index * 0.05, 0.5) },
        duration: 0.35,
        delay: Math.min(index * 0.05, 0.5),
        ease,
      }}
      style={{ borderRadius: 12, minHeight: Math.min(52 + Math.max(minutes - 30, 0) * 0.6, 112) }}
      className={cn(
        "min-w-0 border px-4 py-3",
        quiet ? "border-dashed border-border" : "border-border bg-card",
        block.kind === "fixed" && "bg-raised",
        live && !done && "border-signal bg-signal/5"
      )}
    >
      <div className="flex items-start gap-3">
        {commitment && block.kind !== "prep" && (
          <CompleteToggle commitment={commitment} onRefresh={onRefresh} className="mt-0.5" />
        )}
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "text-sm text-foreground",
              quiet && "text-secondary-text",
              done && "text-muted-foreground line-through decoration-muted-foreground/50"
            )}
          >
            {title}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular">
            {live && !done && <span className="text-signal-ink">Now · </span>}
            {subtitle(plan, block)}
          </p>
        </div>
        {task && !done && <PriorityDot priority={task.priority} className="mt-1.5" />}
        {task && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label={`Why ${title} is here`}
            className="relative -mr-1 grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors after:absolute after:-inset-1 hover:bg-raised hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <ChevronDown className={cn("size-4 transition-transform duration-200", open && "rotate-180")} />
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {open && task && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.22, ease }}
            className="overflow-hidden"
          >
            <p className="max-w-prose pt-3 text-[13px] leading-5 text-secondary-text">{task.reason}</p>
            {task.steps.length > 0 && (
              <ul className="mt-2 max-w-prose list-disc space-y-1 pl-4 text-[13px] leading-5 text-secondary-text marker:text-muted-foreground">
                {task.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

"use client"

import { useEffect, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"

import { PriorityDot } from "@/components/commitments/meta"
import type { Commitment } from "@/types/commitment"

const MAX_CHIPS = 12

/** Shared by the chips here and the blocks in PlanDay, so a chip flies into its slot. */
export const flightId = (commitmentId: string) => `plan-${commitmentId}`

/** While the plan is being built: the user's commitments keep re-sorting themselves. */
export function PlanStage({ commitments }: { commitments: Commitment[] }) {
  const reduceMotion = useReducedMotion()
  const [order, setOrder] = useState(() => commitments.slice(0, MAX_CHIPS))
  const [phase, setPhase] = useState(0)

  const phases = [
    `Reading ${commitments.length} open ${commitments.length === 1 ? "commitment" : "commitments"}`,
    "Weighing each deadline against the work left",
    "Working out what depends on what",
    "Finding room in your days",
  ]
  const lastPhase = phases.length - 1

  useEffect(() => {
    const timer = setInterval(() => setPhase((p) => Math.min(p + 1, lastPhase)), 3500)
    return () => clearInterval(timer)
  }, [lastPhase])

  useEffect(() => {
    if (reduceMotion) return
    const timer = setInterval(
      () =>
        setOrder((items) => {
          // move one item to a new place: reads as sorting, not as noise
          const next = [...items]
          const [moved] = next.splice(Math.floor(Math.random() * next.length), 1)
          next.splice(Math.floor(Math.random() * (next.length + 1)), 0, moved)
          return next
        }),
      900
    )
    return () => clearInterval(timer)
  }, [reduceMotion])

  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-card px-6 py-12 md:px-12">
      {!reduceMotion && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-linear-to-r from-transparent via-signal/10 to-transparent"
          animate={{ x: ["-100%", "300%"] }}
          transition={{ duration: 2.8, ease: "easeInOut", repeat: Infinity }}
        />
      )}

      <div role="status" className="relative h-6 text-center text-sm text-foreground">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={phase}
            initial={{ opacity: 0, y: 6, filter: "blur(3px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -6, filter: "blur(3px)" }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          >
            {phases[phase]}
          </motion.p>
        </AnimatePresence>
      </div>

      <ul aria-hidden className="relative mx-auto mt-8 flex max-w-2xl flex-wrap justify-center gap-2">
        {order.map((c) => (
          <motion.li
            key={c.id}
            layoutId={reduceMotion ? undefined : flightId(c.id)}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            style={{ borderRadius: 10 }}
            className="flex max-w-60 items-center gap-2 border border-border bg-background px-3 py-2 text-[13px] text-secondary-text"
          >
            <PriorityDot priority={c.priority} />
            <span className="truncate">{c.title}</span>
          </motion.li>
        ))}
      </ul>
    </div>
  )
}

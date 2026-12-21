"use client"

import { useState } from "react"
import { motion, useReducedMotion } from "framer-motion"
import { X } from "lucide-react"
import { toast } from "sonner"

import { playCompleteSound } from "@/lib/completeSound"
import { cn } from "@/lib/utils"
import { commitmentService } from "@/services/commitmentService"
import type { Commitment } from "@/types/commitment"

interface CompleteToggleProps {
  commitment: Commitment
  onRefresh: () => void
  className?: string
}

/** Round tick box: ticks at once, saves in the background, and unticks if saving fails. */
export function CompleteToggle({ commitment, onRefresh, className }: CompleteToggleProps) {
  const { status, title } = commitment
  const reduceMotion = useReducedMotion()
  const [saving, setSaving] = useState(false)

  // what the user just chose, until the refreshed commitment catches up
  const [chosen, setChosen] = useState<boolean | null>(null)
  const [prevStatus, setPrevStatus] = useState(status)
  if (prevStatus !== status) {
    setPrevStatus(status)
    setChosen(null)
  }
  const checked = chosen ?? status === "completed"

  // pulse only when it becomes ticked on screen, not on first render
  const [prevChecked, setPrevChecked] = useState(checked)
  const [pulse, setPulse] = useState(false)
  if (prevChecked !== checked) {
    setPrevChecked(checked)
    setPulse(checked)
  }

  async function toggle() {
    if (saving) return
    const next = !checked
    setChosen(next)
    setSaving(true)
    if (next) playCompleteSound()
    try {
      await commitmentService.updateStatus(commitment.id, next ? "completed" : "pending")
      onRefresh()
    } catch {
      setChosen(null)
      toast.error("Couldn't save that. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  if (status === "cancelled") {
    return (
      <span
        role="img"
        aria-label="Cancelled"
        className={cn("grid size-5 shrink-0 place-items-center rounded-full border border-border text-muted-foreground", className)}
      >
        <X className="size-3" strokeWidth={2} />
      </span>
    )
  }

  return (
    <motion.button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={`Complete: ${title}`}
      onClick={toggle}
      whileTap={reduceMotion ? undefined : { scale: 0.85 }}
      className={cn(
        // the ::after makes the target 36px without making the circle bigger
        "group/tick relative grid size-5 shrink-0 cursor-pointer place-items-center rounded-full border-[1.5px] outline-none transition-colors duration-150 after:absolute after:-inset-2 after:rounded-full focus-visible:ring-2 focus-visible:ring-signal/70 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        checked
          ? "border-positive bg-positive text-background"
          : "border-muted-foreground/60 text-positive hover:border-positive hover:bg-positive/10",
        className
      )}
    >
      {pulse && !reduceMotion && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-positive"
          initial={{ scale: 1, opacity: 0.8 }}
          animate={{ scale: 2.2, opacity: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        />
      )}
      {!checked && status === "in_progress" && (
        <span aria-hidden className="absolute size-2 rounded-full bg-muted-foreground group-hover/tick:opacity-0" />
      )}
      <svg
        aria-hidden
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn(
          "size-3 transition-opacity duration-150",
          !checked && "opacity-0 group-hover/tick:opacity-60"
        )}
      >
        <motion.path
          key={String(checked)}
          d="M2.5 6.5 5 9l4.5-5.5"
          initial={pulse && !reduceMotion ? { pathLength: 0 } : false}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
    </motion.button>
  )
}

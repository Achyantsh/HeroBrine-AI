"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { CheckCircle2, Circle, CircleDot, XCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import type { Commitment } from "@/types/commitment"
import { CommitmentActionsMenu } from "@/components/commitments/CommitmentActionsMenu"
import { PriorityDot, formatDay, formatTime, sourceText } from "@/components/commitments/meta"

const statusIcon = {
  pending: Circle,
  in_progress: CircleDot,
  completed: CheckCircle2,
  cancelled: XCircle,
} as const

interface CommitmentRowProps {
  commitment: Commitment
  showDay?: boolean
  onEdit: (commitment: Commitment) => void
  onRefresh: () => void
}

export function CommitmentRow({ commitment, showDay = false, onEdit, onRefresh }: CommitmentRowProps) {
  const StatusIcon = statusIcon[commitment.status] ?? Circle
  const done = commitment.status === "completed" || commitment.status === "cancelled"
  // pulse only when the status changes while the row is on screen, not on first render
  const [prevStatus, setPrevStatus] = useState(commitment.status)
  const [justCompleted, setJustCompleted] = useState(false)
  if (prevStatus !== commitment.status) {
    setPrevStatus(commitment.status)
    setJustCompleted(commitment.status === "completed")
  }
  const overdue =
    !done && commitment.deadline != null && new Date(commitment.deadline) < new Date()

  return (
    <li
      className={cn(
        "group grid h-14 grid-cols-[16px_minmax(0,1fr)_auto_32px] items-center gap-3 rounded-lg px-3 transition-colors duration-150 hover:bg-raised",
        done && "text-muted-foreground"
      )}
    >
      <motion.span
        key={commitment.status}
        className="relative flex size-4"
        initial={justCompleted ? { scale: 0.4 } : false}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 520, damping: 14 }}
      >
        {justCompleted && (
          <motion.span
            aria-hidden
            className="absolute inset-0 rounded-full ring-2 ring-positive"
            initial={{ scale: 1, opacity: 0.8 }}
            animate={{ scale: 2.4, opacity: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
        <StatusIcon
          aria-label={commitment.status.replace("_", " ")}
          className={cn(
            "size-4",
            commitment.status === "completed" ? "text-positive" : "text-muted-foreground"
          )}
          strokeWidth={1.5}
        />
      </motion.span>

      <div className="min-w-0">
        <p className={cn("truncate text-sm text-foreground", done && "text-muted-foreground line-through decoration-muted-foreground/50")}>
          {commitment.title}
        </p>
        <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
          {sourceText(commitment.source)}
          {commitment.category && commitment.category !== "other" ? ` · ${commitment.category}` : ""}
        </p>
      </div>

      <div className="flex items-center gap-4">
        {commitment.deadline && (
          <span
            className={cn(
              "font-mono text-xs tabular",
              overdue ? "text-destructive" : "text-secondary-text"
            )}
          >
            {showDay && `${formatDay(commitment.deadline)} · `}
            {formatTime(commitment.deadline)}
          </span>
        )}
        <PriorityDot priority={commitment.priority} className="w-16" withLabel />
      </div>

      <div className="opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100">
        <CommitmentActionsMenu commitment={commitment} onEdit={onEdit} onRefresh={onRefresh} />
      </div>
    </li>
  )
}

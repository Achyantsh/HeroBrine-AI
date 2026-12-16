"use client"

import Link from "next/link"
import { Handoff } from "@/components/ui/motion"
import { ArrowRight } from "lucide-react"
import type { Commitment } from "@/types/commitment"
import { CommitmentRow } from "@/components/dashboard/CommitmentRow"

interface UpcomingCommitmentsProps {
  commitments: Commitment[]
  loading: boolean
  onEdit: (commitment: Commitment) => void
  onRefresh: () => void
}

const LIMIT = 6

export function UpcomingCommitments({ commitments, loading, onEdit, onRefresh }: UpcomingCommitmentsProps) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const upcoming = commitments
    .filter((c) => {
      if (!c.deadline) return false
      const d = new Date(c.deadline)
      d.setHours(0, 0, 0, 0)
      return d > today
    })
    .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime())

  return (
    <section aria-labelledby="upcoming-title" className="rounded-2xl border border-border bg-card p-2">
      <div className="flex h-11 items-center justify-between px-3">
        <h2 id="upcoming-title" className="text-sm font-medium text-foreground">
          Upcoming
        </h2>
        <Link
          href="/commitments"
          className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          View all
          {upcoming.length > LIMIT && (
            <span className="font-mono tabular">{upcoming.length}</span>
          )}
          <ArrowRight className="size-3.5" strokeWidth={1.5} />
        </Link>
      </div>

      <Handoff
        loading={loading}
        skeleton={
          <div className="space-y-1 px-1 pb-1">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-14 rounded-lg bg-raised/60" />
            ))}
          </div>
        }
      >
        {upcoming.length === 0 ? (
          <div className="mx-1 mb-1 rounded-lg border border-dashed border-border px-4 py-6 text-center">
            <p className="text-sm text-secondary-text">No upcoming deadlines</p>
            <p className="mt-1 text-xs text-muted-foreground">Capture a message above and its dates show up here</p>
          </div>
        ) : (
          <ul className="space-y-0.5">
            {upcoming.slice(0, LIMIT).map((c) => (
              <CommitmentRow key={c.id} commitment={c} showDay onEdit={onEdit} onRefresh={onRefresh} />
            ))}
          </ul>
        )}
      </Handoff>
    </section>
  )
}

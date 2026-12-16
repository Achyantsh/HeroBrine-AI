"use client"

import type { Commitment } from "@/types/commitment"
import { Handoff } from "@/components/ui/motion"
import { CommitmentRow } from "@/components/dashboard/CommitmentRow"

interface TodaysCommitmentsProps {
  commitments: Commitment[]
  loading: boolean
  onEdit: (commitment: Commitment) => void
  onRefresh: () => void
}

export function TodaysCommitments({ commitments, loading, onEdit, onRefresh }: TodaysCommitmentsProps) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const todays = commitments
    .filter((c) => {
      if (!c.deadline) return false
      const d = new Date(c.deadline)
      d.setHours(0, 0, 0, 0)
      return d.getTime() === today.getTime()
    })
    .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime())

  return (
    <section aria-labelledby="today-title" className="rounded-2xl border border-border bg-card p-2">
      <div className="flex h-11 items-center justify-between px-3">
        <h2 id="today-title" className="text-sm font-medium text-foreground">
          Today
        </h2>
        <span className="font-mono text-xs text-muted-foreground tabular">{todays.length}</span>
      </div>

      <Handoff
        loading={loading}
        skeleton={
          <div className="space-y-1 px-1 pb-1">
            {[0, 1].map((i) => (
              <div key={i} className="h-14 rounded-lg bg-raised/60" />
            ))}
          </div>
        }
      >
        {todays.length === 0 ? (
          <div className="mx-1 mb-1 rounded-lg border border-dashed border-border px-4 py-6 text-center">
            <p className="text-sm text-secondary-text">Nothing due today</p>
            <p className="mt-1 text-xs text-muted-foreground">Upcoming deadlines are listed below</p>
          </div>
        ) : (
          <ul className="space-y-0.5">
            {todays.map((c) => (
              <CommitmentRow key={c.id} commitment={c} onEdit={onEdit} onRefresh={onRefresh} />
            ))}
          </ul>
        )}
      </Handoff>
    </section>
  )
}

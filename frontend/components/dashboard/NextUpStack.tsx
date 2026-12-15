"use client"

import { useEffect, useMemo, useState } from "react"
import type { Commitment } from "@/types/commitment"
import { cn } from "@/lib/utils"
import {
  formatDay,
  formatRelative,
  formatTime,
  isOpen,
  sourceText,
} from "@/components/commitments/meta"

/*
 * The dashboard's one rich moment: the next three open deadlines as a stack
 * of paper index cards, tilted in CSS 3D. Everything around it stays graphite.
 */

const paper = {
  background:
    // ruled lines under a red header rule, on a warm card stock
    "linear-gradient(to bottom, transparent 39px, rgb(196 84 84 / 0.55) 39px, rgb(196 84 84 / 0.55) 40px, transparent 40px)," +
    "repeating-linear-gradient(to bottom, transparent 0 21px, rgb(64 92 128 / 0.13) 21px 22px)," +
    "linear-gradient(180deg, #f7f3ea 0%, #ece6d9 100%)",
  backgroundPosition: "0 0, 0 40px, 0 0",
  boxShadow:
    "inset 0 1px 0 rgb(255 255 255 / 0.7), 0 2px 0 #d3cab8, 0 3px 0 #bfb5a1, 0 22px 36px -14px rgb(0 0 0 / 0.55), 0 4px 10px -4px rgb(0 0 0 / 0.3)",
} as const

const layers = [
  "translate3d(0, 0, 0) rotateZ(-2.5deg)",
  "translate3d(10px, -16px, -48px) rotateZ(2deg)",
  "translate3d(-6px, -30px, -96px) rotateZ(-0.5deg)",
]

function IndexCard({
  commitment,
  depth,
  now,
  onOpen,
}: {
  commitment: Commitment
  depth: number
  now: Date
  onOpen?: (c: Commitment) => void
}) {
  const top = depth === 0
  const deadline = commitment.deadline!
  const overdue = new Date(deadline) < now

  return (
    <button
      type="button"
      tabIndex={top ? 0 : -1}
      aria-hidden={!top}
      onClick={() => top && onOpen?.(commitment)}
      className={cn(
        "absolute inset-x-0 bottom-0 flex h-[188px] flex-col justify-start rounded-[10px] px-5 text-left text-[#1f1b16] outline-none",
        "transition-transform duration-500 ease-out-soft",
        "focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-4 focus-visible:ring-offset-card",
        !top && "pointer-events-none"
      )}
      style={{
        ...paper,
        transform: layers[depth],
        zIndex: 10 - depth,
        filter: top ? undefined : `brightness(${1 - depth * 0.07})`,
      }}
    >
      <div className="flex h-10 items-center justify-between font-mono text-[12px] tabular">
        <span className={overdue ? "text-[#b42318]" : "text-[#8a4b00]"}>
          {formatDay(deadline)} · {formatTime(deadline)}
        </span>
        <span className="text-[#6b6256]">{formatRelative(deadline, now)}</span>
      </div>

      <p
        className="mt-3 line-clamp-2 text-[17px] font-medium leading-[22px] tracking-[-0.01em]"
        style={{ fontFamily: "var(--font-geist-sans)" }}
      >
        {commitment.title}
      </p>

      <div className="absolute inset-x-5 bottom-3.5 flex items-center justify-between font-mono text-[11px] text-[#6b6256]">
        <span>{sourceText(commitment.source)}</span>
        <span className="capitalize">{commitment.priority}</span>
      </div>
    </button>
  )
}

export function NextUpStack({
  commitments,
  loading,
  onOpen,
}: {
  commitments: Commitment[]
  loading: boolean
  onOpen?: (c: Commitment) => void
}) {
  // re-render once a minute so "in 3h 20m" stays true
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])

  const queue = useMemo(() => {
    const dated = commitments
      .filter((c) => isOpen(c) && c.deadline)
      .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime())
    const upcoming = dated.filter((c) => new Date(c.deadline!) >= now)
    // the most recently missed deadline stays on top until it is dealt with
    const lastOverdue = dated.filter((c) => new Date(c.deadline!) < now).at(-1)
    return (lastOverdue ? [lastOverdue, ...upcoming] : upcoming).slice(0, 3)
  }, [commitments, now])

  return (
    <section
      aria-labelledby="next-up-title"
      className="group/stack flex h-full flex-col rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex items-baseline justify-between">
        <h2 id="next-up-title" className="text-sm font-medium text-foreground">
          Next up
        </h2>
        <span className="font-mono text-xs text-muted-foreground tabular">
          {loading ? "–" : `${queue.length} of ${commitments.filter(isOpen).length} open`}
        </span>
      </div>

      <div className="flex flex-1 items-end justify-center pt-10" style={{ perspective: "1100px" }}>
        <div
          className="relative h-[188px] w-full max-w-[340px] [transform:rotateX(22deg)_rotateY(-10deg)] transition-transform duration-500 ease-out-soft group-hover/stack:[transform:rotateX(10deg)_rotateY(-4deg)] motion-reduce:transition-none"
          style={{ transformStyle: "preserve-3d" }}
        >
          {loading ? (
            <div className="absolute inset-0 rounded-[10px] bg-raised" />
          ) : queue.length === 0 ? (
            <div
              className="absolute inset-0 flex flex-col justify-end rounded-[10px] p-5 text-[#6b6256]"
              style={{ ...paper, transform: layers[0] }}
            >
              <p className="text-[15px] font-medium text-[#1f1b16]">Nothing waiting on you</p>
              <p className="mt-1 font-mono text-[11px]">new deadlines land on this card</p>
            </div>
          ) : (
            queue
              .map((c, i) => (
                <IndexCard key={c.id} commitment={c} depth={i} now={now} onOpen={onOpen} />
              ))
              .reverse()
          )}
        </div>
      </div>
    </section>
  )
}

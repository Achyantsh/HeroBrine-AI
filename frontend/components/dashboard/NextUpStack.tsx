"use client"

import { useEffect, useMemo, useState } from "react"
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  useVelocity,
  type PanInfo,
} from "framer-motion"
import { ChevronLeft, ChevronRight } from "lucide-react"
import type { Commitment } from "@/types/commitment"
import { cn } from "@/lib/utils"
import { CompleteToggle } from "@/components/commitments/CompleteToggle"
import {
  formatDay,
  formatRelative,
  formatTime,
  isOpen,
  sourceText,
} from "@/components/commitments/meta"

/*
 * The dashboard's one rich moment: every open deadline as a deck of paper
 * index cards in CSS 3D. Flip with ← →, a swipe, or the buttons; the top card
 * is thrown off the deck and the rest step forward. Everything around it stays graphite.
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

// the card stays cream in dark mode, so its tick box needs its own colors
const paperTokens = {
  "--muted-foreground": "#4f473c",
  "--positive": "#15803d",
  "--background": "#f7f3ea",
} as React.CSSProperties

const onTick = (target: EventTarget | null) =>
  target instanceof Element && target.closest("[role=checkbox]") != null

const MAX_CARDS = 12
const VISIBLE = 3

// resting pose for each depth; depth 3 is the hidden slot behind the deck
const layer = (depth: number, lifted = false) =>
  [
    { x: 0, y: lifted ? -10 : 0, z: lifted ? 24 : 0, rotateZ: lifted ? -1 : -2.5, opacity: 1 },
    { x: 10, y: -16, z: -48, rotateZ: 2, opacity: 1 },
    { x: -6, y: -30, z: -96, rotateZ: -0.5, opacity: 1 },
    { x: 0, y: -40, z: -140, rotateZ: 0, opacity: 0 },
  ][depth]

const spring = { type: "spring", stiffness: 320, damping: 30, mass: 0.9 } as const

type Pose = { depth: number; lifted: boolean; dir: number }

const cardVariants = {
  // dir 1 = next: the newcomer fades in at the back; dir -1 = back: the old top card is dealt back on
  enter: ({ dir }: Pose) =>
    dir >= 0 ? layer(3) : { x: -260, y: -24, z: 40, rotateZ: -16, opacity: 0 },
  rest: ({ depth, lifted }: Pose) => ({
    ...layer(depth, lifted && depth === 0),
    filter: `brightness(${1 - depth * 0.07})`,
    transition: spring,
  }),
  // next: the top card is thrown off to the left; back: the last card sinks behind the deck
  exit: ({ dir }: Pose) =>
    dir >= 0
      ? {
          x: -300,
          y: -36,
          z: 60,
          rotateZ: -18,
          opacity: 0,
          transition: { duration: 0.38, ease: [0.4, 0, 0.6, 1] as const },
        }
      : { ...layer(3), transition: { duration: 0.25 } },
}

function IndexCard({
  commitment,
  depth,
  now,
  dir,
  lifted,
  reduceMotion,
  canFlip,
  onOpen,
  onRefresh,
  onSwipe,
}: {
  commitment: Commitment
  depth: number
  now: Date
  dir: number
  lifted: boolean
  reduceMotion: boolean
  canFlip: boolean
  onOpen?: (c: Commitment) => void
  onRefresh: () => void
  onSwipe: (dir: number) => void
}) {
  const top = depth === 0
  // the card leans into a fast drag and settles when it slows
  const x = useMotionValue(0)
  const lean = useSpring(
    useTransform(useVelocity(x), [-1800, 0, 1800], [-9, 0, 9], { clamp: true }),
    { stiffness: 380, damping: 28 }
  )
  const deadline = commitment.deadline
  const overdue = deadline != null && new Date(deadline) < now

  function handleDragEnd(_: unknown, info: PanInfo) {
    const push = info.offset.x + info.velocity.x * 0.2
    if (push < -90) onSwipe(1)
    else if (push > 90) onSwipe(-1)
  }

  return (
    <motion.div
      custom={{ depth, lifted, dir }}
      variants={cardVariants}
      // never `false`: a card mounted that way gets stuck when it reaches the front
      initial={reduceMotion ? layer(depth) : "enter"}
      animate="rest"
      exit={reduceMotion ? undefined : "exit"}
      transition={reduceMotion ? { duration: 0 } : spring}
      drag={top ? "x" : false}
      dragSnapToOrigin
      // a lone card has nowhere to go: it rubber-bands back
      dragElastic={canFlip ? 0.6 : 0.12}
      onDragEnd={top && canFlip ? handleDragEnd : undefined}
      onTap={(e) => top && !onTick(e.target) && onOpen?.(commitment)}
      aria-hidden={!top}
      className={cn(
        "absolute inset-x-0 bottom-0 flex h-[188px] select-none flex-col justify-start rounded-[10px] px-5 text-left text-[#1f1b16]",
        top ? "cursor-grab active:cursor-grabbing" : "pointer-events-none"
      )}
      style={{ ...paper, zIndex: 10 - depth, x, rotate: reduceMotion ? 0 : lean }}
    >
      <div className="flex h-10 items-center justify-between gap-3 font-mono text-[11px] tabular">
        {deadline ? (
          <>
            <span className={cn("truncate", overdue ? "text-[#b42318]" : "text-[#8a4b00]")}>
              {formatDay(deadline)} · {formatTime(deadline)}
            </span>
            <span className="shrink-0 text-[#6b6256]">{formatRelative(deadline, now)}</span>
          </>
        ) : (
          <span className="text-[#6b6256]">No date set</span>
        )}
      </div>

      <div className="mt-3 flex items-start gap-3" style={paperTokens}>
        {top ? (
          <CompleteToggle commitment={commitment} onRefresh={onRefresh} className="mt-px" />
        ) : (
          <span className="mt-px size-5 shrink-0 rounded-full border-[1.5px] border-muted-foreground/60" />
        )}
        <p className="line-clamp-2 text-[17px] font-medium leading-[22px] tracking-[-0.01em]">
          {commitment.title}
        </p>
      </div>

      {overdue && (
        <span
          className="absolute right-4 top-[92px] rotate-[-8deg] rounded-[3px] border-[1.5px] border-[#b42318]/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#b42318]/80"
        >
          Overdue
        </span>
      )}

      <div className="absolute inset-x-5 bottom-3.5 flex items-center justify-between font-mono text-[11px] text-[#6b6256]">
        <span>{sourceText(commitment.source)}</span>
        <span className="capitalize">{commitment.priority}</span>
      </div>
    </motion.div>
  )
}

export function NextUpStack({
  commitments,
  loading,
  onOpen,
  onRefresh,
}: {
  commitments: Commitment[]
  loading: boolean
  onOpen?: (c: Commitment) => void
  onRefresh: () => void
}) {
  const reduceMotion = useReducedMotion() ?? false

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
    const overdue = dated.filter((c) => new Date(c.deadline!) < now).reverse()
    // undated ones (often from Discord) come last, newest first, so they aren't lost
    const undated = commitments
      .filter((c) => isOpen(c) && !c.deadline)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    // the most recently missed deadline stays on top, then what's next, then older misses
    return [...overdue.slice(0, 1), ...upcoming, ...overdue.slice(1), ...undated].slice(0, MAX_CARDS)
  }, [commitments, now])

  const [index, setIndex] = useState(0)
  const [dir, setDir] = useState(1)
  const [hovered, setHovered] = useState(false)
  const n = queue.length
  const current = n ? ((index % n) + n) % n : 0

  function flip(step: number) {
    if (n < 2) return
    setDir(step)
    // kept within 0..n-1 so completing a card reveals the one behind it
    setIndex((current + step + n) % n)
  }

  // the deck leans toward the pointer
  const px = useMotionValue(0)
  const py = useMotionValue(0)
  const tiltX = useSpring(useTransform(py, [-0.5, 0.5], [16, 4]), { stiffness: 150, damping: 18 })
  const tiltY = useSpring(useTransform(px, [-0.5, 0.5], [-14, 2]), { stiffness: 150, damping: 18 })

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (reduceMotion) return
    const r = e.currentTarget.getBoundingClientRect()
    px.set((e.clientX - r.left) / r.width - 0.5)
    py.set((e.clientY - r.top) / r.height - 0.5)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const key = e.key
    if ((key === "Enter" || key === " ") && onTick(e.target)) return
    if (key === "ArrowRight" || key === "ArrowDown" || key === "j") flip(1)
    else if (key === "ArrowLeft" || key === "ArrowUp" || key === "k") flip(-1)
    else if (key === "Home" && n) {
      setDir(-1)
      setIndex(0)
    } else if ((key === "Enter" || key === " ") && n) onOpen?.(queue[current])
    else return
    e.preventDefault()
  }

  const visible = Array.from({ length: Math.min(VISIBLE, n) }, (_, depth) => queue[(current + depth) % n])
  const top = n ? queue[current] : null

  return (
    <section
      aria-labelledby="next-up-title"
      className="flex h-full flex-col rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex items-baseline justify-between">
        <h2 id="next-up-title" className="text-sm font-medium text-foreground">
          Next up
        </h2>
        <span className="font-mono text-xs text-muted-foreground tabular">
          {loading ? "–" : `${commitments.filter(isOpen).length} open`}
        </span>
      </div>

      <div
        role="group"
        aria-roledescription="card deck"
        aria-label="Open commitments, soonest deadline first. Left and right arrows flip cards, Enter opens the top card."
        tabIndex={n ? 0 : -1}
        onKeyDown={handleKeyDown}
        onPointerMove={handlePointerMove}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => {
          setHovered(false)
          px.set(0)
          py.set(0)
        }}
        className="group/deck -mx-2 flex flex-1 touch-pan-y items-end justify-center rounded-xl px-2 pb-1 pt-10 outline-none focus-visible:ring-2 focus-visible:ring-signal/70"
        style={{ perspective: "1100px" }}
      >
        <motion.div
          className="relative h-[188px] w-full max-w-[340px]"
          style={{
            transformStyle: "preserve-3d",
            rotateX: reduceMotion ? 18 : tiltX,
            rotateY: reduceMotion ? -8 : tiltY,
          }}
        >
          {loading ? (
            <div className="absolute inset-0 animate-pulse rounded-[10px] bg-raised" />
          ) : n === 0 ? (
            <div
              className="absolute inset-0 flex flex-col justify-end rounded-[10px] p-5 text-[#6b6256]"
              style={{ ...paper, transform: "rotateZ(-2.5deg)" }}
            >
              <p className="text-[15px] font-medium text-[#1f1b16]">Nothing waiting on you</p>
              <p className="mt-1 font-mono text-[11px]">new deadlines land on this card</p>
            </div>
          ) : (
            <AnimatePresence custom={{ depth: 0, lifted: false, dir }}>
              {visible
                .map((c, depth) => (
                  <IndexCard
                    key={c.id}
                    commitment={c}
                    depth={depth}
                    now={now}
                    dir={dir}
                    lifted={hovered}
                    reduceMotion={reduceMotion}
                    canFlip={n > 1}
                    onOpen={onOpen}
                    onRefresh={onRefresh}
                    onSwipe={flip}
                  />
                ))
                .reverse()}
            </AnimatePresence>
          )}
        </motion.div>
      </div>

      <p className="sr-only" aria-live="polite">
        {top ? `Card ${current + 1} of ${n}: ${top.title}, ${top.deadline ? formatRelative(top.deadline, now) : "no date set"}` : ""}
      </p>

      {n > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center gap-1">
            <DeckButton label="Previous card" onClick={() => flip(-1)} disabled={n < 2}>
              <ChevronLeft className="size-4" />
            </DeckButton>
            <span className="min-w-[3.25rem] text-center font-mono text-xs text-secondary-text tabular">
              {String(current + 1).padStart(2, "0")}
              <span className="text-muted-foreground"> / {String(n).padStart(2, "0")}</span>
            </span>
            <DeckButton label="Next card" onClick={() => flip(1)} disabled={n < 2}>
              <ChevronRight className="size-4" />
            </DeckButton>
          </div>
          <p className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
            <kbd className="rounded border border-border bg-raised px-1 font-mono text-[10px]">←</kbd>
            <kbd className="rounded border border-border bg-raised px-1 font-mono text-[10px]">→</kbd>
            flip
            <kbd className="ml-1.5 rounded border border-border bg-raised px-1 font-mono text-[10px]">Enter</kbd>
            open
          </p>
        </div>
      )}
    </section>
  )
}

function DeckButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="grid size-7 place-items-center rounded-md text-secondary-text transition-colors duration-150 hover:bg-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/70 active:scale-95 disabled:pointer-events-none disabled:opacity-40"
    >
      {children}
    </button>
  )
}

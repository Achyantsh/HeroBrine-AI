"use client"

import { useId, useRef, useState, type ReactNode } from "react"
import { AnimatePresence, animate, motion, useMotionValue, type AnimationPlaybackControls } from "framer-motion"
import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

const ease = [0.22, 1, 0.36, 1] as const
const snappy = { type: "spring", stiffness: 520, damping: 38 } as const

/** Crossfade between icons with a short blur, keyed by `swapKey`. */
export function IconSwap({ swapKey, children }: { swapKey: string; children: ReactNode }) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={swapKey}
        className="inline-flex"
        initial={{ opacity: 0, scale: 0.5, filter: "blur(4px)" }}
        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
        exit={{ opacity: 0, scale: 0.5, filter: "blur(4px)" }}
        transition={{ duration: 0.18, ease }}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  )
}

/** Fades the skeleton out and the real content in, instead of a hard swap. */
export function Handoff({ loading, skeleton, children }: { loading: boolean; skeleton: ReactNode; children: ReactNode }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      {loading ? (
        <motion.div key="skeleton" exit={{ opacity: 0, transition: { duration: 0.12 } }}>
          {skeleton}
        </motion.div>
      ) : (
        <motion.div
          key="content"
          initial={{ opacity: 0, y: 4, filter: "blur(2px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{ duration: 0.22, ease }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

type SegmentOption<T extends string> = { value: T; label: string; icon?: LucideIcon }

/** Radio group whose selection pill glides to the tapped option. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T | undefined
  onChange: (value: T) => void
  options: SegmentOption<T>[]
  label: string
  className?: string
}) {
  const pillId = useId()
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  function handleKeyDown(e: React.KeyboardEvent, i: number) {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (i + step + options.length) % options.length
    onChange(options[next].value)
    refs.current[next]?.focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("inline-flex rounded-lg border border-border bg-background p-0.5", className)}
    >
      {options.map(({ value: v, label: text, icon: Icon }, i) => {
        const active = v === value
        return (
          <button
            key={v}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active || (value === undefined && i === 0) ? 0 : -1}
            onClick={() => onChange(v)}
            onKeyDown={(e) => handleKeyDown(e, i)}
            className={cn(
              "relative isolate flex h-8 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {active && (
              <motion.span
                layoutId={pillId}
                transition={snappy}
                className="absolute inset-0 -z-10 rounded-md bg-raised ring-1 ring-border"
              />
            )}
            {Icon && <Icon className="size-4" strokeWidth={1.5} />}
            {text}
          </button>
        )
      })}
    </div>
  )
}

/** On/off switch; the thumb squashes while pressed and springs across. */
export function Switch({
  checked,
  onCheckedChange,
  label,
  disabled,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}) {
  const [pressed, setPressed] = useState(false)

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      className={cn(
        "flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
        checked ? "bg-signal" : "bg-raised ring-1 ring-inset ring-border"
      )}
    >
      <motion.span
        className="block size-5 rounded-full bg-white shadow-sm"
        style={{ originX: checked ? 1 : 0 }}
        animate={{ x: checked ? 16 : 0, scaleX: pressed ? 1.25 : 1, scaleY: pressed ? 0.9 : 1 }}
        transition={snappy}
      />
    </button>
  )
}

/**
 * Destructive action that fires only after a sustained press (pointer, or
 * Space/Enter held). Letting go early drains the fill back out.
 */
export function HoldToConfirm({
  onConfirm,
  children,
  duration = 1.1,
  disabled,
  className,
}: {
  onConfirm: () => void
  children: ReactNode
  duration?: number
  disabled?: boolean
  className?: string
}) {
  const progress = useMotionValue(0)
  const run = useRef<AnimationPlaybackControls | null>(null)
  const [done, setDone] = useState(false)

  function start() {
    if (disabled || done) return
    run.current?.stop()
    run.current = animate(progress, 1, {
      duration: duration * (1 - progress.get()),
      ease: "linear",
      onComplete: () => {
        setDone(true)
        onConfirm()
      },
    })
  }

  function cancel() {
    if (done) return
    run.current?.stop()
    run.current = animate(progress, 0, { duration: 0.25, ease })
  }

  return (
    <motion.button
      type="button"
      disabled={disabled}
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault()
          start()
        }
      }}
      onKeyUp={(e) => (e.key === " " || e.key === "Enter") && cancel()}
      onContextMenu={(e) => e.preventDefault()}
      animate={done ? { scale: [1, 1.04, 1] } : undefined}
      transition={{ duration: 0.3, ease }}
      className={cn(
        "relative isolate inline-flex h-8 select-none items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-destructive/10 px-3 text-sm font-medium text-destructive transition-colors duration-150 hover:bg-destructive/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destructive disabled:opacity-50",
        className
      )}
    >
      <motion.span
        aria-hidden
        className="absolute inset-0 -z-10 origin-left bg-destructive/25"
        style={{ scaleX: progress }}
      />
      {children}
    </motion.button>
  )
}

"use client"

import { useState } from "react"
import { ArrowUp, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { aiService } from "@/services/aiService"
import { QuickActionsGrid } from "@/components/dashboard/QuickActionsGrid"

interface AICommandCenterProps {
  onSuccess?: () => void
  onAction?: (tab: string) => void
}

/** Capture composer: type or paste anything, or pick another source below. */
export function AICommandCenter({ onSuccess, onAction }: AICommandCenterProps) {
  const [input, setInput] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async () => {
    const text = input.trim()
    if (!text || submitting) return

    setSubmitting(true)
    try {
      await aiService.extractText(text)
      setInput("")
      toast.success("Commitments extracted and saved")
      onSuccess?.()
    } catch {
      toast.error("Couldn't extract commitments, try again")
    } finally {
      setSubmitting(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  const canSend = input.trim().length > 0 && !submitting

  return (
    <section
      aria-labelledby="capture-title"
      className="flex h-full flex-col rounded-2xl border border-border bg-card p-2"
    >
      <div className="flex items-baseline justify-between px-3 pb-2 pt-3">
        <h2 id="capture-title" className="text-sm font-medium text-foreground">
          Capture
        </h2>
        <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:flex">
          <kbd className="rounded-[4px] border border-border bg-raised px-1.5 py-px font-mono text-[11px] text-secondary-text">
            Enter
          </kbd>
          to extract
        </span>
      </div>

      <div className="flex flex-1 flex-col rounded-lg border border-border bg-background transition-colors duration-150 focus-within:border-signal/60">
        <label htmlFor="capture-input" className="sr-only">
          Message, note or promise to capture
        </label>
        <textarea
          id="capture-input"
          rows={3}
          placeholder="Paste a message or type a promise, like “send Priya the report by Friday 5 PM”"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={submitting}
          className="min-h-24 flex-1 resize-none bg-transparent px-4 pt-3 text-[15px] leading-6 text-foreground outline-none placeholder:text-muted-foreground disabled:opacity-50"
        />

        <div className="flex items-center justify-between gap-3 px-2 pb-2">
          <QuickActionsGrid onAction={onAction} />
          <button
            type="button"
            aria-label="Extract commitments"
            disabled={!canSend}
            onClick={handleSubmit}
            className="flex size-8 shrink-0 items-center justify-center rounded-md bg-signal text-signal-foreground transition-[opacity,transform] duration-150 ease-out-soft hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.96] disabled:bg-raised disabled:text-muted-foreground"
          >
            {submitting ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <ArrowUp className="size-4" strokeWidth={2} />
            )}
          </button>
        </div>
      </div>
    </section>
  )
}

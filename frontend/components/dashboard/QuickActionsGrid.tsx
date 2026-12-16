"use client"

import { FileText, Image as ImageIcon, Mic, PenLine } from "lucide-react"

const actions = [
  { title: "PDF", hint: "Read a document", icon: FileText, tab: "pdf" },
  { title: "Image", hint: "Screenshots or photos", icon: ImageIcon, tab: "image" },
  { title: "Voice", hint: "Transcribe a recording", icon: Mic, tab: "voice" },
  { title: "Manual", hint: "Write it yourself", icon: PenLine, tab: "manual" },
] as const

interface QuickActionsGridProps {
  onAction?: (tab: string) => void
}

/** The other ways in: a quiet toolbar under the composer. */
export function QuickActionsGrid({ onAction }: QuickActionsGridProps) {
  return (
    <div role="group" aria-label="Capture from" className="flex flex-wrap items-center gap-1">
      {actions.map((action) => {
        const Icon = action.icon
        return (
          <button
            key={action.tab}
            type="button"
            title={action.hint}
            onClick={() => onAction?.(action.tab)}
            className="flex h-8 items-center gap-2 rounded-md border border-border px-3 text-[13px] text-secondary-text transition-colors duration-150 ease-out-soft hover:bg-raised hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.98]"
          >
            <Icon className="size-4 text-muted-foreground" strokeWidth={1.5} />
            {action.title}
          </button>
        )
      })}
    </div>
  )
}

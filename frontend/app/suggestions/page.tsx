"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ArrowUpRight, Check, Loader2, X } from "lucide-react"
import { toast } from "sonner"

import { PriorityDot, formatDay, formatTime } from "@/components/commitments/meta"
import { DashboardLayout } from "@/components/layout/DashboardLayout"
import { MeetingScan } from "@/components/suggestions/MeetingScan"
import { Button } from "@/components/ui/button"
import { errorText, suggestionService, type Suggestion } from "@/services/assistantService"

export default function SuggestionsPage() {
  const [items, setItems] = useState<Suggestion[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    suggestionService
      .list()
      .then(setItems)
      .catch(() => setFailed(true))
  }, [])

  async function decide(item: Suggestion, accept: boolean) {
    try {
      if (accept) await suggestionService.accept(item.id)
      else await suggestionService.dismiss(item.id)
      setItems((all) => all?.filter((i) => i.id !== item.id) ?? null)
      if (accept) toast.success(`Added “${item.title}”`)
    } catch (error) {
      toast.error(errorText(error, "Couldn't save that. Please try again."))
    }
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl space-y-8 pb-8">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Suggestions</h1>
          <p className="mt-1 max-w-prose text-pretty text-sm text-muted-foreground">
            Possible commitments found in Slack and your meetings. Nothing joins your list until you add it.
          </p>
        </header>

        <MeetingScan onFound={setItems} />

        <section aria-labelledby="waiting-title">
          <h2 id="waiting-title" className="mb-3 text-sm font-medium text-foreground">
            Waiting for you
            {items && items.length > 0 && (
              <span className="ml-2 font-normal text-muted-foreground tabular">{items.length}</span>
            )}
          </h2>

          {failed ? (
            <p className="text-sm text-muted-foreground">
              Couldn&apos;t load suggestions. Reload the page to try again.
            </p>
          ) : !items ? (
            <div className="space-y-2">
              {[0, 1].map((i) => (
                <div key={i} className="h-28 animate-pulse rounded-2xl bg-raised/60" />
              ))}
            </div>
          ) : (
            <>
              <ul className="space-y-2">
                <AnimatePresence initial={false}>
                  {items.map((item) => (
                    <SuggestionItem key={item.id} item={item} onDecide={decide} />
                  ))}
                </AnimatePresence>
              </ul>
              {items.length === 0 && (
                <div className="rounded-2xl border border-dashed border-border px-6 py-10 text-center">
                  <p className="text-sm text-secondary-text">Nothing to check right now</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    <Link
                      href="/profile"
                      className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
                    >
                      Connect Slack
                    </Link>{" "}
                    or add a meeting transcript above.
                  </p>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </DashboardLayout>
  )
}

function SuggestionItem({
  item,
  onDecide,
}: {
  item: Suggestion
  onDecide: (item: Suggestion, accept: boolean) => Promise<void>
}) {
  const reduceMotion = useReducedMotion()
  const [busy, setBusy] = useState<"add" | "skip" | null>(null)

  async function decide(accept: boolean) {
    setBusy(accept ? "add" : "skip")
    await onDecide(item, accept)
    setBusy(null)
  }

  const from = `${item.source === "slack" ? "Slack" : "Meeting"}${item.source_label ? ` · ${item.source_label}` : ""}`

  return (
    <motion.li
      layout={!reduceMotion}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: busy === "skip" ? -40 : 40 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-72">
          <p className="text-[15px] font-medium text-foreground">{item.title}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-secondary-text">
            <span className="tabular">
              {item.deadline ? `${formatDay(item.deadline)}, ${formatTime(item.deadline)}` : "No date"}
            </span>
            <PriorityDot priority={item.priority} withLabel />
            {(item.ai_confidence ?? 1) < 0.7 && <span className="text-signal-ink">Not certain this is yours</span>}
          </div>
          {item.description && <p className="mt-2 text-sm leading-6 text-secondary-text">{item.description}</p>}
          {item.excerpt && (
            <blockquote className="mt-3 rounded-lg bg-raised px-3 py-2 text-[13px] leading-5 text-secondary-text">
              “{item.excerpt}”
            </blockquote>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            {item.source_url ? (
              <a
                href={item.source_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 hover:text-foreground"
              >
                {from}
                <ArrowUpRight className="size-3" />
              </a>
            ) : (
              from
            )}
          </p>
        </div>

        <div className="flex gap-1.5">
          <Button size="sm" onClick={() => decide(true)} disabled={busy !== null}>
            {busy === "add" ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
            Add
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => decide(false)}
            disabled={busy !== null}
            aria-label={`Skip: ${item.title}`}
          >
            {busy === "skip" ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}
            Skip
          </Button>
        </div>
      </div>
    </motion.li>
  )
}

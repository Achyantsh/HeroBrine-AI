"use client"

import { useEffect, useState } from "react"
import { CalendarDays, Hash, Link, Loader2, RefreshCw, Settings2, Unlink } from "lucide-react"
import { toast } from "sonner"

import { SlackChannelPicker } from "@/components/integrations/SlackChannelPicker"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  errorText,
  integrationService,
  type Integration,
  type Provider,
} from "@/services/assistantService"

const about: Record<Provider, { name: string; icon: typeof Hash; pitch: string }> = {
  google: {
    name: "Google Calendar",
    icon: CalendarDays,
    pitch: "Deadlines appear in your calendar. Move one there and it moves here too.",
  },
  slack: {
    name: "Slack",
    icon: Hash,
    pitch:
      "Suggests commitments from conversations you pick. Their new messages are sent to Google Gemini to be read.",
  },
}

function syncedText(iso: string | null) {
  if (!iso) return "Not synced yet"
  const time = new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
  return `Last synced ${time}`
}

function statusText(item: Integration) {
  if (!item.available) return "Not set up on this server yet."
  if (!item.connected) return about[item.provider].pitch
  if (item.last_error) return item.last_error
  if (item.provider === "slack" && item.channels.length === 0)
    return "Connected. Choose which conversations to read."
  if (item.provider === "slack")
    return `Reading ${item.channels.map((c) => c.name).join(", ")}. ${syncedText(item.last_synced_at)}.`
  return `${syncedText(item.last_synced_at)}.`
}

export function IntegrationsCard() {
  const [items, setItems] = useState<Integration[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    integrationService
      .list()
      .then(setItems)
      .catch(() => setFailed(true))
  }, [])

  function replace(next: Integration) {
    setItems((all) => all?.map((i) => (i.provider === next.provider ? next : i)) ?? null)
  }

  async function run(key: string, work: () => Promise<void>, fallback: string) {
    setBusy(key)
    try {
      await work()
    } catch (error) {
      toast.error(errorText(error, fallback))
      // the server may have marked the connection as broken
      integrationService.list().then(setItems).catch(() => {})
    } finally {
      setBusy(null)
    }
  }

  const connect = (provider: Provider) =>
    run(
      `${provider}-connect`,
      async () => {
        window.location.href = await integrationService.connectUrl(provider)
      },
      "Couldn't start the connection. Please try again."
    )

  const sync = (provider: Provider) =>
    run(
      `${provider}-sync`,
      async () => {
        replace(await integrationService.sync(provider))
        toast.success(`${about[provider].name} is up to date`)
      },
      "Couldn't sync. Please try again."
    )

  const disconnect = (provider: Provider) =>
    run(
      `${provider}-disconnect`,
      async () => {
        await integrationService.disconnect(provider)
        setItems(await integrationService.list())
        toast.success(`${about[provider].name} disconnected`)
      },
      "Couldn't disconnect. Please try again."
    )

  const slack = items?.find((i) => i.provider === "slack")

  return (
    <section className="rounded-xl border border-border bg-card p-6">
      <h3 className="text-sm font-semibold text-foreground">Calendar and work apps</h3>

      {failed && (
        <p className="mt-4 text-sm text-muted-foreground">
          Couldn&apos;t load your connections. Reload the page to try again.
        </p>
      )}
      {!items && !failed && <div className="mt-4 h-28 animate-pulse rounded-lg bg-raised/60" />}

      {items && (
        <ul className="mt-2 divide-y divide-border">
          {items.map((item) => {
            const { name, icon: Icon } = about[item.provider]
            const broken = item.status === "error"
            return (
              <li key={item.provider} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 last:pb-0">
                <Icon className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.5} />
                <div className="min-w-48 flex-1">
                  <p className="text-sm font-medium text-foreground">
                    {name}
                    {item.connected && item.provider === "slack" && item.label && (
                      <span className="font-normal text-muted-foreground"> · {item.label}</span>
                    )}
                  </p>
                  <p
                    className={cn(
                      "mt-0.5 text-xs leading-5 text-muted-foreground",
                      item.last_error && "text-destructive"
                    )}
                  >
                    {statusText(item)}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {item.connected && !broken && (
                    <>
                      {item.provider === "slack" && (
                        <Button variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
                          <Settings2 className="size-3.5" />
                          Conversations
                        </Button>
                      )}
                      {(item.provider === "google" || item.channels.length > 0) && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => sync(item.provider)}
                          disabled={busy !== null}
                        >
                          <RefreshCw
                            className={cn("size-3.5", busy === `${item.provider}-sync` && "animate-spin")}
                          />
                          {item.provider === "slack" ? "Scan now" : "Sync now"}
                        </Button>
                      )}
                    </>
                  )}
                  {item.available && (!item.connected || broken) && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => connect(item.provider)}
                      disabled={busy !== null}
                    >
                      {busy === `${item.provider}-connect` ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Link className="size-3.5" />
                      )}
                      {broken ? "Reconnect" : "Connect"}
                    </Button>
                  )}
                  {item.connected && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => disconnect(item.provider)}
                      disabled={busy !== null}
                      aria-label={`Disconnect ${name}`}
                      title={`Disconnect ${name}`}
                    >
                      <Unlink className="size-3.5" />
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {slack?.connected && (
        <SlackChannelPicker
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          selected={slack.channels}
          onSaved={replace}
        />
      )}
    </section>
  )
}

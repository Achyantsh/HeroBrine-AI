"use client"

import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  errorText,
  integrationService,
  type Integration,
  type SlackChannel,
} from "@/services/assistantService"

// same limit as MAX_CHANNELS in the backend's slack_service.py
const MAX_CHANNELS = 10

interface PickerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  selected: SlackChannel[]
  onSaved: (integration: Integration) => void
}

export function SlackChannelPicker(props: PickerProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Conversations to read</DialogTitle>
          <DialogDescription>
            Pick up to {MAX_CHANNELS}. HeroBrine reads only these, about every half hour, and never posts.
          </DialogDescription>
        </DialogHeader>
        {/* mounted per opening, so it always starts from what's saved */}
        <PickerBody {...props} />
      </DialogContent>
    </Dialog>
  )
}

function PickerBody({ selected, onOpenChange, onSaved }: PickerProps) {
  const [channels, setChannels] = useState<SlackChannel[] | null>(null)
  const [error, setError] = useState("")
  const [chosen, setChosen] = useState(() => new Map(selected.map((c) => [c.id, c])))
  const [query, setQuery] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    integrationService
      .slackChannels()
      .then(setChannels)
      .catch((e) => setError(errorText(e, "Couldn't load your Slack conversations.")))
  }, [])

  function toggle(channel: SlackChannel) {
    setChosen((prev) => {
      const next = new Map(prev)
      if (!next.delete(channel.id)) next.set(channel.id, channel)
      return next
    })
  }

  async function save() {
    setSaving(true)
    try {
      onSaved(await integrationService.chooseSlackChannels([...chosen.values()]))
      onOpenChange(false)
      toast.success(chosen.size ? "Saved. New suggestions arrive with the next scan." : "Slack scanning is paused")
    } catch (e) {
      toast.error(errorText(e, "Couldn't save your choice. Please try again."))
    } finally {
      setSaving(false)
    }
  }

  const visible = channels?.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase())) ?? []

  return (
    <div className="space-y-4">
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search channels and people"
        aria-label="Search channels and people"
      />
      <div className="h-64 overflow-y-auto rounded-lg border border-border p-1">
        {error ? (
          <p className="p-4 text-sm text-destructive">{error}</p>
        ) : !channels ? (
          <div className="grid h-full place-items-center">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : visible.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Nothing matches “{query}”</p>
        ) : (
          visible.map((channel) => (
            <label
              key={channel.id}
              className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-raised has-disabled:cursor-default has-disabled:opacity-50"
            >
              <input
                type="checkbox"
                className="size-4 accent-signal"
                checked={chosen.has(channel.id)}
                disabled={!chosen.has(channel.id) && chosen.size >= MAX_CHANNELS}
                onChange={() => toggle(channel)}
              />
              <span className="truncate">{channel.name}</span>
            </label>
          ))
        )}
      </div>
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground tabular">
          {chosen.size} of {MAX_CHANNELS} picked
        </span>
        <Button onClick={save} disabled={saving || !channels}>
          {saving && <Loader2 className="size-4 animate-spin" />}
          Save
        </Button>
      </div>
    </div>
  )
}

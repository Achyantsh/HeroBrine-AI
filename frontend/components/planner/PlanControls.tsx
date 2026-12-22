"use client"

import { Loader2 } from "lucide-react"

import { Segmented } from "@/components/ui/motion"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { PlanSettings } from "@/services/assistantService"

function hourLabel(hour: number) {
  if (hour === 24) return "Midnight"
  return `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`
}

function HourSelect({
  label,
  value,
  hours,
  onChange,
}: {
  label: string
  value: number
  hours: number[]
  onChange: (hour: number) => void
}) {
  return (
    <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger size="sm" className="w-28" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-64">
        {hours.map((hour) => (
          <SelectItem key={hour} value={String(hour)}>
            {hourLabel(hour)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function PlanControls({
  settings,
  onChange,
  onBuild,
  building,
  hasPlan,
  disabled,
}: {
  settings: PlanSettings
  onChange: (settings: PlanSettings) => void
  onBuild: () => void
  building: boolean
  hasPlan: boolean
  disabled: boolean
}) {
  const set = (patch: Partial<PlanSettings>) => onChange({ ...settings, ...patch })

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onBuild()
      }}
      className="rounded-2xl border border-border bg-card p-2"
    >
      <label htmlFor="plan-focus" className="sr-only">
        Anything the plan should respect
      </label>
      <input
        id="plan-focus"
        value={settings.focus}
        maxLength={500}
        onChange={(e) => set({ focus: e.target.value })}
        disabled={building}
        placeholder="Anything to plan around? “Low energy today”, “finish the DBMS assignment first”"
        className="h-12 w-full bg-transparent px-3 text-[15px] text-foreground outline-none placeholder:text-muted-foreground disabled:opacity-50"
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-1 pb-1 pt-1">
        <Segmented
          label="How far to plan"
          value={String(settings.days) as "1" | "3" | "7"}
          onChange={(days) => set({ days: Number(days) })}
          options={[
            { value: "1", label: "Today" },
            { value: "3", label: "3 days" },
            { value: "7", label: "Week" },
          ]}
        />
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>Between</span>
          <HourSelect
            label="Start of your day"
            value={settings.start_hour}
            hours={Array.from({ length: 24 }, (_, h) => h)}
            onChange={(start_hour) =>
              set({ start_hour, end_hour: Math.max(settings.end_hour, start_hour + 1) })
            }
          />
          <span>and</span>
          <HourSelect
            label="End of your day"
            value={settings.end_hour}
            hours={Array.from({ length: 24 - settings.start_hour }, (_, i) => settings.start_hour + 1 + i)}
            onChange={(end_hour) => set({ end_hour })}
          />
        </div>
        <button
          type="submit"
          disabled={building || disabled}
          className="ml-auto flex h-9 items-center gap-2 rounded-lg bg-signal px-4 text-sm font-medium text-signal-foreground transition-[opacity,scale] duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.97] disabled:bg-raised disabled:text-muted-foreground"
        >
          {building && <Loader2 className="size-4 animate-spin" />}
          {building ? "Planning" : hasPlan ? "Rebuild plan" : "Build my plan"}
        </button>
      </div>
    </form>
  )
}

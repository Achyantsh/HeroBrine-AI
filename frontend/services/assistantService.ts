import { isAxiosError } from "axios"

import api from "@/lib/api"
import type { Category, Commitment, Priority } from "@/types/commitment"

export interface AppNotification {
  id: string
  type: string
  title: string
  body: string | null
  link: string | null
  read_at: string | null
  created_at: string
}

export type Provider = "google" | "slack"

export interface SlackChannel {
  id: string
  name: string
}

export interface Integration {
  provider: Provider
  /** false until the server has this provider's keys */
  available: boolean
  connected: boolean
  status: "active" | "error" | null
  label: string | null
  last_synced_at: string | null
  last_error: string | null
  channels: SlackChannel[]
}

export interface Suggestion {
  id: string
  source: "slack" | "meeting"
  source_label: string | null
  source_url: string | null
  excerpt: string | null
  title: string
  description: string | null
  category: Category
  priority: Priority
  deadline: string | null
  estimated_duration: number | null
  ai_confidence: number | null
  created_at: string
}

export interface OutsideEvent {
  id: string
  title: string
  start: string
  end: string
  all_day: boolean
  busy: boolean
  url: string | null
}

export interface PlanSettings {
  days: number
  start_hour: number
  end_hour: number
  focus: string
}

export interface PlanBlock {
  id: string
  kind: "work" | "prep" | "fixed" | "calendar"
  commitment_id: string | null
  title: string
  start: string
  end: string
  part: number
  parts: number
}

export interface PlanTask {
  title: string
  category: Category
  priority: Priority
  deadline: string | null
  minutes: number
  reason: string
  steps: string[]
}

interface Shortfall {
  commitment_id: string
  missing_minutes: number
}

export interface Plan {
  ai: boolean
  generated_at: string
  timezone: string
  settings: PlanSettings
  warnings: string[]
  headline: string
  summary: string
  tasks: Record<string, PlanTask>
  blocks: PlanBlock[]
  days: { date: string; free_minutes: number }[]
  at_risk: Shortfall[]
  later: Shortfall[]
  passed: string[]
  insights: { kind: "risk" | "conflict" | "opportunity" | "habit"; title: string; detail: string }[]
}

/** The server's own explanation when it sent one, otherwise the fallback. */
export function errorText(error: unknown, fallback: string) {
  const detail = isAxiosError(error) ? error.response?.data?.detail : undefined
  return typeof detail === "string" ? detail : fallback
}

export const notificationService = {
  async list() {
    const { data } = await api.get<{ items: AppNotification[]; unread: number }>("/notifications")
    return data
  },
  async markAllRead() {
    await api.post("/notifications/read")
  },
  async sendTest() {
    await api.post("/notifications/test")
  },
}

export const integrationService = {
  async list() {
    const { data } = await api.get<Integration[]>("/integrations")
    return data
  },
  async connectUrl(provider: Provider) {
    const { data } = await api.post<{ url: string }>(`/integrations/${provider}/connect`)
    return data.url
  },
  async finish(code: string, state: string) {
    const { data } = await api.post<Integration>("/integrations/callback", { code, state })
    return data
  },
  async sync(provider: Provider) {
    const { data } = await api.post<Integration>(`/integrations/${provider}/sync`)
    return data
  },
  async disconnect(provider: Provider) {
    await api.delete(`/integrations/${provider}`)
  },
  async slackChannels() {
    const { data } = await api.get<SlackChannel[]>("/integrations/slack/channels")
    return data
  },
  async chooseSlackChannels(channels: SlackChannel[]) {
    const { data } = await api.put<Integration>("/integrations/slack/channels", { channels })
    return data
  },
  async googleEvents(start: Date, end: Date) {
    const { data } = await api.get<OutsideEvent[]>("/integrations/google/events", {
      params: { start: start.toISOString(), end: end.toISOString() },
    })
    return data
  },
}

export const suggestionService = {
  async list() {
    const { data } = await api.get<Suggestion[]>("/suggestions")
    return data
  },
  async accept(id: string) {
    const { data } = await api.post<Commitment>(`/suggestions/${id}/accept`)
    return data
  },
  async dismiss(id: string) {
    await api.post(`/suggestions/${id}/dismiss`)
  },
  async scanMeeting(input: { text?: string; file?: File }) {
    const form = new FormData()
    if (input.text) form.append("text", input.text)
    if (input.file) form.append("file", input.file)
    const { data } = await api.post<Suggestion[]>("/suggestions/scan", form, {
      headers: { "Content-Type": "multipart/form-data" },
    })
    return data
  },
}

export const plannerService = {
  async get() {
    const { data } = await api.get<Plan | null>("/planner")
    return data
  },
  async create(settings: PlanSettings) {
    const { data } = await api.post<Plan>("/planner", settings)
    return data
  },
}

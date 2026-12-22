"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import {
  Bell,
  Check,
  Clock3,
  Loader2,
  Monitor,
  Moon,
  Settings,
  Sun,
} from "lucide-react"
import { useTheme } from "next-themes"
import { toast } from "sonner"

import { DashboardLayout } from "@/components/layout/DashboardLayout"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { IconSwap, Segmented, Switch } from "@/components/ui/motion"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { supabase } from "@/lib/supabase"
import { errorText, notificationService } from "@/services/assistantService"

const noop = () => () => {}

type ProfileSettings = {
  id: string
  timezone: string
  notifications_enabled: boolean
  discord_id: string | null
  discord_notifications: boolean
  daily_digest: boolean
  digest_hour: number
}

const COLUMNS =
  "id, timezone, notifications_enabled, discord_id, discord_notifications, daily_digest, digest_hour"

function hourLabel(hour: number) {
  return `${hour % 12 || 12}:00 ${hour < 12 ? "AM" : "PM"}`
}

function isTimezone(name: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name })
    return true
  } catch {
    return false
  }
}

/** One labelled on/off row. */
function ToggleRow({
  title,
  hint,
  checked,
  onChange,
  disabled,
  children,
}: {
  title: string
  hint: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  children?: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-4 p-4">
      <div>
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
        {children}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} label={title} disabled={disabled} />
    </div>
  )
}

export default function SettingsPage() {
  const { resolvedTheme, theme, setTheme } = useTheme()
  // theme is unknown on the server; render the picker unselected until mounted
  const mounted = useSyncExternalStore(noop, () => true, () => false)
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    if (!saved) return
    const id = setTimeout(() => setSaved(false), 1600)
    return () => clearTimeout(id)
  }, [saved])

  const [profile, setProfile] = useState<ProfileSettings | null>(null)
  const [timezone, setTimezone] = useState("UTC")
  const [notificationsEnabled, setNotificationsEnabled] = useState(true)
  const [discordEnabled, setDiscordEnabled] = useState(true)
  const [digestEnabled, setDigestEnabled] = useState(true)
  const [digestHour, setDigestHour] = useState(8)
  const [testing, setTesting] = useState(false)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const isDarkMode = resolvedTheme === "dark"

  useEffect(() => {
    let cancelled = false

    async function loadSettings() {
      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser()

        if (userError || !user) {
          throw userError ?? new Error("No authenticated user.")
        }

        const { data, error } = await supabase
          .from("profiles")
          .select(COLUMNS)
          .eq("id", user.id)
          .single()

        if (error) {
          throw error
        }

        if (!cancelled) {
          setProfile(data)
          setTimezone(data.timezone ?? "UTC")
          setNotificationsEnabled(data.notifications_enabled ?? true)
          setDiscordEnabled(data.discord_notifications)
          setDigestEnabled(data.daily_digest)
          setDigestHour(data.digest_hour)
        }
      } catch (error) {
        console.error("Failed to load settings:", error)

        if (!cancelled) {
          toast.error("Failed to load settings.")
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadSettings()

    return () => {
      cancelled = true
    }
  }, [])

  async function handleSave() {
    if (!profile) {
      toast.error("Profile settings are unavailable.")
      return
    }

    const normalizedTimezone = timezone.trim() || "UTC"
    if (!isTimezone(normalizedTimezone)) {
      toast.error(`"${normalizedTimezone}" isn't a known timezone. Try Asia/Kolkata.`)
      return
    }

    setSaving(true)

    try {
      const { data, error } = await supabase
        .from("profiles")
        .update({
          timezone: normalizedTimezone,
          notifications_enabled: notificationsEnabled,
          discord_notifications: discordEnabled,
          daily_digest: digestEnabled,
          digest_hour: digestHour,
        })
        .eq("id", profile.id)
        .select(COLUMNS)
        .single()

      if (error) {
        throw error
      }

      setProfile(data)
      setTimezone(data.timezone)
      setNotificationsEnabled(data.notifications_enabled)

      setSaved(true)
      toast.success("Settings saved successfully.")
    } catch (error) {
      console.error("Failed to save settings:", error)
      toast.error("Failed to save settings.")
    } finally {
      setSaving(false)
    }
  }

  async function handleTest() {
    setTesting(true)
    try {
      await notificationService.sendTest()
      toast.success("Sent. Check your Discord messages.")
    } catch (error) {
      toast.error(errorText(error, "Couldn't send the test message. Please try again."))
    } finally {
      setTesting(false)
    }
  }

  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader2 className="size-8 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    )
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center gap-3">
          <Settings className="size-6 text-primary" />

          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Settings
            </h1>

            <p className="text-sm text-muted-foreground">
              Manage your HeroBrine preferences and appearance.
            </p>
          </div>
        </div>

        <section className="rounded-xl border border-border bg-card p-6">
          <div className="mb-5 flex items-start gap-3">
            {isDarkMode ? (
              <Moon className="mt-0.5 size-5 text-primary" />
            ) : (
              <Sun className="mt-0.5 size-5 text-primary" />
            )}

            <div>
              <h2 className="text-base font-semibold text-foreground">
                Appearance
              </h2>

              <p className="text-sm text-muted-foreground">
                Choose how HeroBrine looks on this device.
              </p>
            </div>
          </div>

          <Segmented
            label="Theme"
            className="w-full sm:w-auto"
            value={mounted ? (theme as "light" | "dark" | "system") : undefined}
            onChange={setTheme}
            options={[
              { value: "light", label: "Light", icon: Sun },
              { value: "dark", label: "Dark", icon: Moon },
              { value: "system", label: "System", icon: Monitor },
            ]}
          />
        </section>

        <section className="rounded-xl border border-border bg-card p-6">
          <div className="mb-5 flex items-start gap-3">
            <Clock3 className="mt-0.5 size-5 text-primary" />

            <div>
              <h2 className="text-base font-semibold text-foreground">
                Timezone
              </h2>

              <p className="text-sm text-muted-foreground">
                Used for deadlines, reminders, and calendar views.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="timezone"
              className="text-sm font-medium text-foreground"
            >
              IANA timezone
            </label>

            <Input
              id="timezone"
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
              placeholder="Asia/Kolkata"
            />

            <p className="text-xs text-muted-foreground">
              Examples: Asia/Kolkata, Europe/London, America/New_York.
            </p>
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card p-6">
          <div className="mb-5 flex items-start gap-3">
            <Bell className="mt-0.5 size-5 text-primary" />

            <div>
              <h2 className="text-base font-semibold text-foreground">
                Notifications
              </h2>

              <p className="text-sm text-muted-foreground">
                Choose what HeroBrine tells you about, and where.
              </p>
            </div>
          </div>

          <div className="divide-y divide-border rounded-lg border border-border">
            <ToggleRow
              title="Commitment notifications"
              hint="A day before, an hour before, and when something becomes overdue."
              checked={notificationsEnabled}
              onChange={setNotificationsEnabled}
            />
            <ToggleRow
              title="Daily summary"
              hint="One message a day with everything still open."
              checked={digestEnabled}
              onChange={setDigestEnabled}
              disabled={!notificationsEnabled}
            >
              <Select
                value={String(digestHour)}
                onValueChange={(v) => setDigestHour(Number(v))}
                disabled={!notificationsEnabled || !digestEnabled}
              >
                <SelectTrigger size="sm" className="mt-3 w-32" aria-label="Time of the daily summary">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  {Array.from({ length: 24 }, (_, hour) => (
                    <SelectItem key={hour} value={String(hour)}>
                      {hourLabel(hour)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </ToggleRow>
            <ToggleRow
              title="Send to Discord too"
              hint={
                profile?.discord_id
                  ? "Direct messages from the HeroBrine bot. You need to share a server with it."
                  : "Connect Discord on your Profile page first."
              }
              checked={discordEnabled && Boolean(profile?.discord_id)}
              onChange={setDiscordEnabled}
              disabled={!notificationsEnabled || !profile?.discord_id}
            >
              {profile?.discord_id && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={handleTest}
                  disabled={testing}
                >
                  {testing && <Loader2 className="size-3.5 animate-spin" />}
                  Send a test message
                </Button>
              )}
            </ToggleRow>
          </div>
        </section>

        <div className="flex justify-end">
          <Button
            type="button"
            onClick={handleSave}
            disabled={saving || !profile}
          >
            {(saving || saved) && (
              <IconSwap swapKey={saving ? "busy" : "done"}>
                {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              </IconSwap>
            )}
            {saving ? "Saving" : saved ? "Saved" : "Save settings"}
          </Button>
        </div>
      </div>
    </DashboardLayout>
  )
}
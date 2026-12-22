"use client"

import { useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { errorText, integrationService } from "@/services/assistantService"

/** Google and Slack send people back here after they approve (or refuse) access. */
export default function IntegrationCallbackPage() {
  const router = useRouter()
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return // the code works only once; Strict Mode runs effects twice
    started.current = true

    async function finish() {
      await Promise.resolve() // toasts sent before the layout's Toaster mounts are lost
      const params = new URLSearchParams(window.location.search)
      const code = params.get("code")
      const state = params.get("state")
      if (!code || !state) {
        toast.error("The connection was cancelled.")
        return
      }
      try {
        const { provider } = await integrationService.finish(code, state)
        toast.success(
          provider === "slack"
            ? "Slack connected. Now choose which conversations to read."
            : "Google Calendar connected. Your deadlines will appear there shortly."
        )
        if (provider === "google") integrationService.sync("google").catch(() => {})
      } catch (error) {
        toast.error(errorText(error, "Couldn't finish connecting. Please try again."))
      }
    }

    finish().then(() => router.replace("/profile"))
  }, [router])

  return (
    <main className="grid min-h-screen place-items-center" role="status">
      <p className="flex items-center gap-3 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Finishing the connection
      </p>
    </main>
  )
}

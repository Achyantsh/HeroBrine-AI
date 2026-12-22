"use client"

import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"

import { notificationService, type AppNotification } from "@/services/assistantService"

const POLL_MS = 60_000

// Kept outside the hook: every page mounts its own Navbar, and a page change
// must not announce the same notification twice.
let newestSeen: number | null = null

function announce(items: AppNotification[]) {
  const newest = Math.max(0, ...items.map((n) => Date.parse(n.created_at)))
  const since = newestSeen
  newestSeen = Math.max(newestSeen ?? 0, newest)
  if (since === null) return // first load: the bell already shows what's waiting

  const fresh = items.filter((n) => !n.read_at && Date.parse(n.created_at) > since)
  if (fresh.length === 1) toast(fresh[0].title, { description: fresh[0].body })
  else if (fresh.length > 1) toast(`${fresh.length} new notifications`, { description: fresh[0].title })
}

export function useNotifications() {
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function load() {
      if (document.hidden) return
      try {
        const { items, unread } = await notificationService.list()
        if (cancelled) return
        setNotifications(items)
        setUnreadCount(unread)
        announce(items)
      } catch {
        // non-critical: the next poll tries again
      }
    }

    load()
    const timer = setInterval(load, POLL_MS)
    document.addEventListener("visibilitychange", load)
    return () => {
      cancelled = true
      clearInterval(timer)
      document.removeEventListener("visibilitychange", load)
    }
  }, [])

  const markAllRead = useCallback(async () => {
    setUnreadCount(0)
    try {
      await notificationService.markAllRead()
    } catch {
      // the next poll brings the unread mark back
    }
  }, [])

  return { notifications, unreadCount, markAllRead }
}

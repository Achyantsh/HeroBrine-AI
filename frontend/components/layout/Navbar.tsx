"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Bell, Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { UserMenu } from "@/components/auth/UserMenu"
import { navItems, LogoMark } from "@/components/layout/Sidebar"
import { useNotifications } from "@/hooks/useNotifications"
import type { AppNotification } from "@/services/assistantService"

const dotColor: Record<string, string> = {
  overdue: "bg-destructive",
  integration: "bg-destructive",
  due_soon: "bg-signal",
  due_tomorrow: "bg-signal",
  suggestions: "bg-signal",
}

function sentAt(iso: string) {
  const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60_000)
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes}m`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`
  return `${Math.floor(minutes / (24 * 60))}d`
}

function NotificationItem({ notification }: { notification: AppNotification }) {
  return (
    <DropdownMenuItem asChild className="cursor-pointer items-start gap-3 px-2 py-2.5">
      <Link href={notification.link ?? "/dashboard"}>
        <span
          aria-hidden
          className={cn(
            "mt-1.5 size-1.5 shrink-0 rounded-full",
            dotColor[notification.type] ?? "bg-muted-foreground"
          )}
        />
        <span className="min-w-0 flex-1">
          <span className={cn("block text-sm", notification.read_at ? "text-secondary-text" : "text-foreground")}>
            {notification.title}
          </span>
          {notification.body && (
            <span className="mt-0.5 line-clamp-3 block whitespace-pre-line text-xs leading-5 text-muted-foreground">
              {notification.body}
            </span>
          )}
        </span>
        <time dateTime={notification.created_at} className="shrink-0 pt-0.5 text-xs text-muted-foreground tabular">
          {sentAt(notification.created_at)}
        </time>
      </Link>
    </DropdownMenuItem>
  )
}

function pageTitle(pathname: string) {
  if (pathname === "/settings") return "Settings"
  if (pathname === "/profile") return "Profile"
  return navItems.find((item) => pathname.startsWith(item.href))?.label ?? ""
}

export function Navbar({ className }: { className?: string }) {
  const pathname = usePathname()
  const { resolvedTheme, setTheme } = useTheme()
  const { notifications, unreadCount, markAllRead } = useNotifications()
  const isDarkMode = resolvedTheme === "dark"

  return (
    <header
      className={cn(
        "sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-background px-4 md:px-8",
        className
      )}
    >
      <div className="flex items-center gap-2.5 pl-10 md:pl-0">
        <LogoMark className="md:hidden" />
        <span className="text-sm text-muted-foreground">{pageTitle(pathname)}</span>
      </div>

      <div className="flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground hover:text-foreground"
              onClick={() => setTheme(isDarkMode ? "light" : "dark")}
              aria-label="Toggle theme"
            >
              {/* CSS picks the icon so server and client HTML match */}
              <span className="relative size-4">
                <Sun
                  className="absolute inset-0 size-4 scale-50 opacity-0 blur-[3px] transition-[opacity,scale,filter] duration-200 ease-out-soft dark:scale-100 dark:opacity-100 dark:blur-none"
                  strokeWidth={1.5}
                />
                <Moon
                  className="absolute inset-0 size-4 transition-[opacity,scale,filter] duration-200 ease-out-soft dark:scale-50 dark:opacity-0 dark:blur-[3px]"
                  strokeWidth={1.5}
                />
              </span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Toggle theme</TooltipContent>
        </Tooltip>

        <DropdownMenu
          onOpenChange={(open) => {
            if (open && unreadCount > 0) markAllRead()
          }}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={
                    unreadCount > 0
                      ? `Notifications, ${unreadCount} unread`
                      : "Notifications"
                  }
                  className="relative text-muted-foreground hover:text-foreground"
                >
                  <Bell className="size-4" strokeWidth={1.5} />
                  {unreadCount > 0 && (
                    <span
                      aria-hidden
                      className="absolute right-2 top-2 size-1.5 rounded-full bg-signal ring-2 ring-background"
                    />
                  )}
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>Notifications</TooltipContent>
          </Tooltip>

          <DropdownMenuContent align="end" className="w-[min(24rem,calc(100vw-2rem))]">
            <DropdownMenuLabel>Notifications</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {notifications.length === 0 ? (
              <div className="px-2 py-6 text-center text-sm text-muted-foreground">
                Reminders and your daily summary show up here
              </div>
            ) : (
              <div className="max-h-96 overflow-y-auto">
                {notifications.map((notification) => (
                  <NotificationItem key={notification.id} notification={notification} />
                ))}
              </div>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <UserMenu />
      </div>
    </header>
  )
}

"use client"

import { usePathname } from "next/navigation"
import { Bell, Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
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
import type { Notification } from "@/hooks/useNotifications"

const dotColor: Record<Notification["type"], string> = {
  overdue: "bg-destructive",
  due_today: "bg-signal",
  due_tomorrow: "bg-muted-foreground",
  completed: "bg-positive",
}

function NotificationItem({ notification }: { notification: Notification }) {
  return (
    <div className="flex items-start gap-3 rounded-md px-2 py-2 text-sm">
      <span
        aria-hidden
        className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", dotColor[notification.type])}
      />
      <span className="text-foreground">{notification.message}</span>
    </div>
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
  const { notifications, unreadCount, setOpened } = useNotifications()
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
            if (open) setOpened(true)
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

          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel className="flex items-center justify-between">
              <span>Notifications</span>
              <span className="font-mono text-xs font-normal text-muted-foreground tabular">
                {notifications.length}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {notifications.length === 0 ? (
              <div className="px-2 py-6 text-center text-sm text-muted-foreground">
                Nothing new
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto">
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

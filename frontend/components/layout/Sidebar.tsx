"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard,
  ListChecks,
  Calendar,
  Brain,
  BarChart3,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"

interface NavItem {
  label: string
  href: string
  icon: React.ElementType
}

export const navItems: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Commitments", href: "/commitments", icon: ListChecks },
  { label: "Calendar", href: "/calendar", icon: Calendar },
  { label: "AI Planner", href: "/ai-planner", icon: Brain },
  { label: "Analytics", href: "/analytics", icon: BarChart3 },
]

const settingsItem: NavItem = {
  label: "Settings",
  href: "/settings",
  icon: Settings,
}

/** Flat mark: an index card with its header rule, in one solid color. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden
      className={cn("size-5 text-foreground", className)}
    >
      <rect x="2.75" y="4.75" width="14.5" height="11.5" rx="2.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <rect x="2" y="4" width="16" height="4.5" rx="2.5" fill="currentColor" />
      <path d="M6 12h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function NavLink({
  item,
  active,
  collapsed,
}: {
  item: NavItem
  active: boolean
  collapsed: boolean
}) {
  const Icon = item.icon
  const link = (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors duration-150",
        collapsed && "w-9 justify-center px-0",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground hairline-top shadow-[0_0_0_1px_var(--sidebar-border)]"
          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
      )}
    >
      <Icon className="size-4 shrink-0" strokeWidth={1.5} />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </Link>
  )

  if (!collapsed) return link

  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={8}>
        {item.label}
      </TooltipContent>
    </Tooltip>
  )
}

export function Sidebar({ className }: { className?: string }) {
  const [collapsed, setCollapsed] = useState(false)
  const pathname = usePathname()

  return (
    <>
      {/* Desktop */}
      <aside
        data-sidebar
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex",
          collapsed ? "w-16" : "w-60",
          className
        )}
      >
        <div
          className={cn(
            "flex h-14 shrink-0 items-center gap-2.5 px-5",
            collapsed && "justify-center px-0"
          )}
        >
          <LogoMark />
          {!collapsed && (
            <span className="text-[15px] font-medium tracking-tight text-sidebar-foreground">
              HeroBrine AI
            </span>
          )}
        </div>

        <nav
          aria-label="Main"
          className={cn(
            "flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 pt-4",
            collapsed && "items-center"
          )}
        >
          {navItems.map((item) => (
            <NavLink
              key={item.href}
              item={item}
              active={pathname === item.href}
              collapsed={collapsed}
            />
          ))}
        </nav>

        <div
          className={cn(
            "flex flex-col gap-0.5 border-t border-sidebar-border p-3",
            collapsed && "items-center"
          )}
        >
          <NavLink
            item={settingsItem}
            active={pathname === settingsItem.href}
            collapsed={collapsed}
          />
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors duration-150 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-ring",
              collapsed && "w-9 justify-center px-0"
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-4" strokeWidth={1.5} />
            ) : (
              <>
                <PanelLeftClose className="size-4" strokeWidth={1.5} />
                <span>Collapse</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile */}
      <div className="md:hidden">
        <Sheet>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="fixed left-3 top-3 z-40"
              aria-label="Open menu"
            >
              <Menu className="size-4" strokeWidth={1.5} />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-64 bg-sidebar p-0">
            <SheetHeader className="h-14 flex-row items-center gap-2.5 border-b border-sidebar-border px-5">
              <LogoMark />
              <SheetTitle className="text-[15px] font-medium text-sidebar-foreground">
                HeroBrine AI
              </SheetTitle>
            </SheetHeader>
            <nav aria-label="Main" className="flex flex-col gap-0.5 p-3">
              {[...navItems, settingsItem].map((item) => (
                <NavLink
                  key={item.href}
                  item={item}
                  active={pathname === item.href}
                  collapsed={false}
                />
              ))}
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </>
  )
}

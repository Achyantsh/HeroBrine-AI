"use client"

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import type { AnalyticsData } from "@/lib/analytics"
import { axisTick, tooltipStyle, useChartTheme } from "@/components/analytics/chart-theme"

interface CompletionLineChartProps {
  analytics: AnalyticsData | null
  loading: boolean
}

/** The page's main chart: what you captured vs what you closed, per week. */
export function CompletionLineChart({ analytics }: CompletionLineChartProps) {
  const t = useChartTheme()
  const data = analytics?.weeklyData ?? []
  const created = data.reduce((n, w) => n + w.created, 0)
  const completed = data.reduce((n, w) => n + w.completed, 0)

  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-sm text-secondary-text">Captured vs completed</h2>
          <p className="mt-2 text-[28px] font-medium leading-none tracking-[-0.01em] text-foreground tabular">
            {completed}
            <span className="text-muted-foreground"> / {created}</span>
          </p>
        </div>
        <div className="flex items-center gap-4 font-mono text-xs text-muted-foreground">
          <span className="flex items-center gap-2">
            <span className="h-0.5 w-3 rounded-full" style={{ background: t.accent }} />
            Completed
          </span>
          <span className="flex items-center gap-2">
            <span className="h-0.5 w-3 rounded-full" style={{ background: t.neutral }} />
            Captured
          </span>
        </div>
      </div>

      <div className="mt-6 h-72">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id="completed-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={t.accent} stopOpacity={0.18} />
                <stop offset="100%" stopColor={t.accent} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={t.grid} vertical={false} />
            <XAxis dataKey="week" tick={axisTick(t)} axisLine={false} tickLine={false} tickMargin={10} />
            <YAxis tick={axisTick(t)} axisLine={false} tickLine={false} allowDecimals={false} width={40} />
            <Tooltip {...tooltipStyle(t)} cursor={{ stroke: t.border }} />
            <Area
              type="monotone"
              dataKey="created"
              name="Captured"
              stroke={t.neutral}
              strokeWidth={1.5}
              strokeDasharray="4 4"
              fill="transparent"
              dot={false}
              activeDot={{ r: 3, fill: t.neutral, stroke: "none" }}
            />
            <Area
              type="monotone"
              dataKey="completed"
              name="Completed"
              stroke={t.accent}
              strokeWidth={2}
              fill="url(#completed-fill)"
              dot={false}
              activeDot={{ r: 4, fill: t.accent, stroke: t.surface, strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

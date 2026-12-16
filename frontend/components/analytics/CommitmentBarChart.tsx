"use client"

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { AnalyticsData } from "@/lib/analytics"
import { axisTick, tooltipStyle, useChartTheme } from "@/components/analytics/chart-theme"

interface CommitmentBarChartProps {
  analytics: AnalyticsData | null
  loading: boolean
}

/** Compact weekly volume. The latest week carries the accent. */
export function CommitmentBarChart({ analytics }: CommitmentBarChartProps) {
  const t = useChartTheme()
  const data = analytics?.weeklyData ?? []
  const lastIndex = data.length - 1

  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      <h2 className="text-sm text-secondary-text">Captured per week</h2>
      <div className="mt-6 h-48">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 0, right: 0, left: -24, bottom: 0 }}>
            <CartesianGrid stroke={t.grid} vertical={false} />
            <XAxis dataKey="week" tick={axisTick(t)} axisLine={false} tickLine={false} tickMargin={8} />
            <YAxis tick={axisTick(t)} axisLine={false} tickLine={false} allowDecimals={false} width={40} />
            <Tooltip {...tooltipStyle(t)} cursor={{ fill: t.grid }} />
            <Bar
              dataKey="created"
              name="Captured"
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
              shape={(props: unknown) => {
                const p = props as { x: number; y: number; width: number; height: number; index: number }
                return (
                  <rect
                    x={p.x}
                    y={p.y}
                    width={p.width}
                    height={p.height}
                    rx={4}
                    fill={p.index === lastIndex ? t.accent : t.neutral}
                  />
                )
              }}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

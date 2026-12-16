"use client"

import { useTheme } from "next-themes"

/**
 * Recharts writes colors into SVG attributes, where CSS variables are not
 * reliable, so charts read concrete values from the graphite ramp here.
 * One accent per chart; everything else is a neutral step.
 */
export function useChartTheme() {
  const { resolvedTheme } = useTheme()
  const dark = resolvedTheme !== "light"

  return dark
    ? {
        accent: "#f5a524",
        strong: "#ededed",
        neutral: "#5a5a60",
        faint: "#2e2e31",
        grid: "rgba(237,237,237,0.06)",
        text: "#85858b",
        surface: "#19191b",
        border: "rgba(237,237,237,0.10)",
        foreground: "#ededed",
      }
    : {
        accent: "#e08e0b",
        strong: "#171717",
        neutral: "#a3a3a3",
        faint: "#e5e5e5",
        grid: "rgba(23,23,23,0.06)",
        text: "#737373",
        surface: "#ffffff",
        border: "rgba(23,23,23,0.10)",
        foreground: "#171717",
      }
}

export type ChartTheme = ReturnType<typeof useChartTheme>

export function tooltipStyle(t: ChartTheme) {
  return {
    contentStyle: {
      backgroundColor: t.surface,
      border: `1px solid ${t.border}`,
      borderRadius: 10,
      fontSize: 12,
      fontFamily: "var(--font-geist-mono)",
      color: t.foreground,
      boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
    },
    labelStyle: { color: t.text, marginBottom: 4 },
    itemStyle: { color: t.foreground, padding: 0 },
  }
}

export const axisTick = (t: ChartTheme) => ({
  fontSize: 11,
  fill: t.text,
  fontFamily: "var(--font-geist-mono)",
})

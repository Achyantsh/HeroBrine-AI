"use client"

import { useMemo } from "react"
import { motion } from "framer-motion"

import { DashboardLayout } from "@/components/layout/DashboardLayout"
import { CommitmentBarChart } from "@/components/analytics/CommitmentBarChart"
import { PriorityPieChart } from "@/components/analytics/PriorityPieChart"
import { CompletionLineChart } from "@/components/analytics/CompletionLineChart"
import { CategoryHorizontalBar } from "@/components/analytics/CategoryHorizontalBar"
import { ProductivityScore } from "@/components/analytics/ProductivityScore"
import { WeeklySummaryCards } from "@/components/analytics/WeeklySummaryCards"
import { AIRecommendationCard } from "@/components/analytics/AIRecommendationCard"
import { useCommitments } from "@/hooks/useCommitments"
import { computeAnalytics, type AnalyticsData } from "@/lib/analytics"

export default function AnalyticsPage() {
  const { commitments, loading } = useCommitments()

  const analytics: AnalyticsData | null = useMemo(() => {
    if (loading || commitments.length === 0) return null
    return computeAnalytics(commitments)
  }, [commitments, loading])

  const since = useMemo(() => {
    if (!commitments.length) return null
    const first = Math.min(...commitments.map((c) => new Date(c.created_at).getTime()))
    return new Date(first).toLocaleDateString("en-US", { month: "short", day: "numeric" })
  }, [commitments])

  return (
    <DashboardLayout>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-[1440px] space-y-8 pb-8"
      >
        <header className="space-y-2">
          <h1 className="text-3xl font-medium tracking-[-0.02em] text-foreground md:text-4xl">
            Analytics
          </h1>
          {since && (
            <p className="font-mono text-[13px] text-muted-foreground tabular">
              {commitments.length} commitments since {since}
            </p>
          )}
        </header>

        {loading && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-[116px] rounded-xl bg-raised/60" />
              ))}
            </div>
            <div className="h-96 rounded-2xl bg-raised/60" />
          </div>
        )}

        {!loading && analytics && (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <ProductivityScore analytics={analytics} loading={loading} />
              <WeeklySummaryCards analytics={analytics} loading={loading} />
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <CompletionLineChart analytics={analytics} loading={loading} />
              </div>
              <PriorityPieChart analytics={analytics} loading={loading} />
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <CommitmentBarChart analytics={analytics} loading={loading} />
              <CategoryHorizontalBar analytics={analytics} loading={loading} />
            </div>

            <AIRecommendationCard analytics={analytics} loading={loading} />
          </>
        )}

        {!loading && !analytics && (
          <div className="rounded-2xl border border-dashed border-border px-6 py-16 text-center">
            <p className="text-sm text-secondary-text">No analytics yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Capture a few commitments and their trends show up here
            </p>
          </div>
        )}
      </motion.div>
    </DashboardLayout>
  )
}

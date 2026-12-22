"use client"

import { useState, useCallback } from "react"
import { motion } from "framer-motion"
import { useCommitments } from "@/hooks/useCommitments"
import { DashboardLayout } from "@/components/layout/DashboardLayout"
import { GreetingHeader } from "@/components/dashboard/GreetingHeader"
import { AICommandCenter } from "@/components/dashboard/AICommandCenter"
import { NextUpStack } from "@/components/dashboard/NextUpStack"
import { TodaysCommitments } from "@/components/dashboard/TodaysCommitments"
import { UpcomingCommitments } from "@/components/dashboard/UpcomingCommitments"
import { AIInsightsCard } from "@/components/dashboard/AIInsightsCard"
import { SummaryCards } from "@/components/dashboard/SummaryCards"
import { UploadDialog } from "@/components/upload/UploadDialog"
import { EditCommitmentDialog } from "@/components/commitments/EditCommitmentDialog"
import type { Commitment } from "@/types/commitment"

export default function DashboardPage() {
  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadTab, setUploadTab] = useState("text")
  const [editCommitment, setEditCommitment] = useState<Commitment | null>(null)
  const [editOpen, setEditOpen] = useState(false)

  const { commitments, loading, refresh } = useCommitments()

  const handleAction = useCallback((tab: string) => {
    setUploadTab(tab)
    setUploadOpen(true)
  }, [])

  const handleEdit = useCallback((commitment: Commitment) => {
    setEditCommitment(commitment)
    setEditOpen(true)
  }, [])

  return (
    <DashboardLayout>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-[1440px] space-y-8 pb-8"
      >
        <GreetingHeader commitments={commitments} />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <AICommandCenter onSuccess={refresh} onAction={handleAction} />
          </div>
          <NextUpStack commitments={commitments} loading={loading} onOpen={handleEdit} onRefresh={refresh} />
        </div>

        <SummaryCards commitments={commitments} />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <TodaysCommitments
              commitments={commitments}
              loading={loading}
              onEdit={handleEdit}
              onRefresh={refresh}
            />
            <UpcomingCommitments
              commitments={commitments}
              loading={loading}
              onEdit={handleEdit}
              onRefresh={refresh}
            />
          </div>
          <div>
            <AIInsightsCard commitments={commitments} loading={loading} />
          </div>
        </div>
      </motion.div>

      <UploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        defaultTab={uploadTab}
        onSuccess={refresh}
      />

      <EditCommitmentDialog
        commitment={editCommitment}
        open={editOpen}
        onOpenChange={setEditOpen}
        onSuccess={refresh}
      />
    </DashboardLayout>
  )
}

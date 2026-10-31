"use client";
// 我玩过的 · 单个故事的游玩记录（要登录）
import { Suspense } from "react";
import { RequireAuth } from "@/components/auth/AuthShell";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { PlayRecord } from "@/components/dashboard/PlayRecord";

export default function PlayRecordPage({ params }: { params: { storyId: string } }) {
  return (
    <RequireAuth>
      <DashboardShell>
        <Suspense><PlayRecord storyId={params.storyId} /></Suspense>
      </DashboardShell>
    </RequireAuth>
  );
}

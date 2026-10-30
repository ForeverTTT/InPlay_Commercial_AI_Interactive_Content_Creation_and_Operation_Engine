"use client";
// 数据看板：单个作品（要登录，只能看自己的作品）
import { Suspense } from "react";
import { RequireAuth } from "@/components/auth/AuthShell";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { StoryDashboard } from "@/components/dashboard/StoryDashboard";

export default function StoryDashboardPage({ params }: { params: { storyId: string } }) {
  return (
    <RequireAuth>
      <DashboardShell active={{ kind: "story", id: params.storyId }}>
        <Suspense><StoryDashboard storyId={params.storyId} /></Suspense>
      </DashboardShell>
    </RequireAuth>
  );
}

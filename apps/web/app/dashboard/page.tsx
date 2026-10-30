"use client";
// 数据看板：全部作品 / 我的游玩（?tab=works|plays）
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { RequireAuth } from "@/components/auth/AuthShell";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { MyPlays, WorksOverview } from "@/components/dashboard/Overview";

function Inner() {
  const tab = useSearchParams().get("tab") === "plays" ? "plays" : "works";
  return (
    <DashboardShell active={{ kind: tab }}>
      {tab === "plays" ? <MyPlays /> : <WorksOverview />}
    </DashboardShell>
  );
}

export default function DashboardPage() {
  return <Suspense><RequireAuth><Inner /></RequireAuth></Suspense>;
}

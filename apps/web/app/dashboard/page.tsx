"use client";
// 数据看板：全部作品 / 我玩过的（?tab=works|plays）
import { Suspense } from "react";
import { RequireAuth } from "@/components/auth/AuthShell";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { DashboardHome } from "@/components/dashboard/Overview";

export default function DashboardPage() {
  return <Suspense><RequireAuth><DashboardShell><DashboardHome /></DashboardShell></RequireAuth></Suspense>;
}

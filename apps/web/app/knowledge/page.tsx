"use client";
// 知识库页（ToB）：作者账号下的私有知识库
import { Suspense } from "react";
import { RequireAuth } from "@/components/auth/AuthShell";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { KnowledgeHome } from "@/components/knowledge/KnowledgeHome";

export default function KnowledgePage() {
  return <Suspense><RequireAuth><DashboardShell><KnowledgeHome /></DashboardShell></RequireAuth></Suspense>;
}

"use client";
// 故事工坊（界面设计第 6 节）：要登录；只能打开自己的作品，别人的作品显示"找不到这个故事"
import { Suspense } from "react";
import { RequireAuth } from "@/components/auth/AuthShell";
import { StudioShell } from "@/components/workshop/StudioShell";

export default function StudioPage({ params }: { params: { id: string } }) {
  return (
    <Suspense>
      <RequireAuth><StudioShell id={params.id} /></RequireAuth>
    </Suspense>
  );
}

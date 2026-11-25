"use client";
// 数据看板 / 知识库布局（界面设计 v4）：应用窗口 + 左侧栏 + 右侧整页内容；作品之间从"全部作品"片单切换
import type { ReactNode } from "react";
import { AppFrame } from "../lobby/AppFrame";

export function DashboardShell({ children }: { active?: unknown; children: ReactNode }) {
  return (
    <AppFrame>
      <div className="relative fade-in">{children}</div>
    </AppFrame>
  );
}

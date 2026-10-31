"use client";
// 数据看板布局（界面设计第 8 节）：顶栏 + 整页内容；不再用左侧栏，作品之间从"全部作品"片单切换
import type { ReactNode } from "react";
import { TopBar } from "../lobby/TopBar";

export function DashboardShell({ children }: { active?: unknown; children: ReactNode }) {
  return (
    <div className="relative min-h-screen fade-in">
      <TopBar />
      {children}
    </div>
  );
}

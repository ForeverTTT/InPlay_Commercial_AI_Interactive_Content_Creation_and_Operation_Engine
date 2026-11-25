// 根布局：自托管字体（v4：Inter + 思源黑体；游玩画面用思源宋体；字标斜体用 Cormorant Garamond）（fontsource 按 unicode-range 分片，浏览器只下载用到的字）、深浅主题、全局颗粒和暗角、Provider
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/noto-sans-sc/400.css";
import "@fontsource/noto-sans-sc/500.css";
import "@fontsource/noto-sans-sc/600.css";
import "@fontsource/noto-sans-sc/700.css";
import "@fontsource/noto-serif-sc/500.css";
import "@fontsource/noto-serif-sc/700.css";
import "@fontsource/cormorant-garamond/500-italic.css";
import "@fontsource/cormorant-garamond/600-italic.css";
import "@/styles/globals.css";
import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { GrainOverlay } from "@/components/ui/Decor";
import { NavProgress } from "@/components/ui/NavProgress";
import { THEME_INIT } from "@/lib/theme";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "InPlay · 每一幕，都由你决定",
  description: "写下一句开场，AI 整理角色、搭出分支剧情、画出每一幕，几分钟变成一部可以玩的互动影像。",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" data-theme="dark" suppressHydrationWarning>
      <head>
        {/* 渲染前设好主题，避免闪一下另一套颜色（界面设计 4.8） */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className="min-h-screen bg-bg0">
        <Providers>
          <div className="desktop-only">{children}</div>
        </Providers>
        {/* 换页进度条：点链接后立刻有反馈（开发模式第一次打开页面要编译几秒） */}
        <Suspense fallback={null}><NavProgress /></Suspense>
        {/* 只做电脑网页端：小于 1024 宽时显示提示，不做适配（工程架构设计 11.9） */}
        <div className="narrow-notice fixed inset-0 z-[90] hidden flex-col items-center justify-center gap-4 bg-bg0 px-10 text-center">
          <p className="font-serif text-xl text-t1">请用电脑浏览器打开</p>
          <p className="text-sm text-t2">InPlay 为 1280 宽以上的屏幕设计。</p>
        </div>
        <GrainOverlay />
      </body>
    </html>
  );
}

"use client";
// 深浅主题（界面设计 4.8）：第一次打开跟随系统；手动切换后记在本机；<html data-theme="dark|light">
import { useCallback, useEffect, useState } from "react";

export type Theme = "dark" | "light";
export const THEME_KEY = "inplay.theme";

/** 放在 <head> 里、渲染前执行：避免先闪一下另一套主题 */
export const THEME_INIT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="dark"&&t!=="light"){t=window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="dark"}})();`;

const current = (): Theme => (typeof document !== "undefined" && document.documentElement.dataset.theme === "light" ? "light" : "dark");

export function useTheme() {
  const [theme, setTheme] = useState<Theme>("dark");
  useEffect(() => {
    setTheme(current());
    const mo = new MutationObserver(() => setTheme(current()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);
  const toggle = useCallback(() => {
    const next: Theme = current() === "dark" ? "light" : "dark";
    const root = document.documentElement;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce) root.classList.add("theme-switching");
    root.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch { /* 不可用就只在本页生效 */ }
    if (!reduce) setTimeout(() => root.classList.remove("theme-switching"), 320);
  }, []);
  return { theme, toggle };
}

"use client";
// 登录状态：应用启动时调一次 GET /api/auth/me（没登录返回 null，不报错）。
// 任何接口返回 401 时（会话过期、在别处登出）都会把状态置为未登录，受保护的页面随之跳到登录页。
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { auth, me, type AuthUser } from "../api";

interface Identity {
  user: AuthUser | null;
  ready: boolean;
  /** 兼容旧代码：显示用的昵称 */
  nickname: string;
  setNickname: (n: string) => Promise<void>;
  refresh: () => Promise<AuthUser | null>;
  setUser: (u: AuthUser | null) => void;
  logout: () => Promise<void>;
}

const Ctx = createContext<Identity>({
  user: null, ready: false, nickname: "", setNickname: async () => undefined, refresh: async () => null,
  setUser: () => undefined, logout: async () => undefined,
});

export function IdentityProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await auth.me();
        setUser(r.user);
        setReady(true);
        return r.user;
      } catch {
        await new Promise((ok) => setTimeout(ok, 1200 * (attempt + 1)));
      }
    }
    setReady(true);
    return null;
  }, []);

  useEffect(() => {
    void refresh();
    const on = () => setUser(null);
    window.addEventListener("inplay:unauthorized", on);
    return () => window.removeEventListener("inplay:unauthorized", on);
  }, [refresh]);

  const setNickname = useCallback(async (n: string) => {
    const r = await me.patch(n);
    setUser((u) => (u ? { ...u, nickname: r.nickname } : u));
  }, []);

  const logout = useCallback(async () => {
    try { await auth.logout(); } catch { /* 忽略 */ }
    setUser(null);
  }, []);

  return (
    <Ctx.Provider value={{ user, ready, nickname: user?.nickname ?? "", setNickname, refresh, setUser, logout }}>
      {children}
    </Ctx.Provider>
  );
}

export const useIdentity = () => useContext(Ctx);

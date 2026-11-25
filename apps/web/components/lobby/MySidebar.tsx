"use client";
// "我的"面板（界面设计 v4）：右侧滑出的圆角浮动面板，宽 360
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { BarChart3, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArtPlaceholder, EmptyState, GuestAvatar, Skeleton } from "@/components/ui/Decor";
import { friendly, me } from "@/lib/api";
import { compact, timeAgo } from "@/lib/format";
import { useIdentity } from "@/lib/identity/IdentityProvider";
import type { MyStory } from "@/lib/types";
import { LIMITS } from "@inplay/story-schema";

export function statusLabel(s: MyStory): { text: string; tone: string } {
  if (!s.published) return { text: "草稿", tone: "bg-sunk text-t2" };
  if (s.visibility === "delisted") return { text: "已下架", tone: "bg-[var(--soft-bad)] text-bad" };
  if (s.visibility === "unlisted") return { text: "不公开", tone: "bg-sunk text-t2" };
  return { text: "已发布", tone: "bg-[var(--soft-good)] text-good" };
}

function Nickname() {
  const { nickname, setNickname } = useIdentity();
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) ref.current?.select();
  }, [editing]);
  const commit = async () => {
    const v = ref.current?.value.trim() ?? "";
    if (!v || v === nickname) return setEditing(false);
    try {
      await setNickname(v);
      setErr(null);
      setEditing(false);
    } catch (e) {
      setErr(friendly(e));
    }
  };
  return (
    <div className="min-w-0 flex-1">
      {editing ? (
        <input ref={ref} defaultValue={nickname} maxLength={LIMITS.NICKNAME_MAX} onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); }}
          className="underline-input h-9 text-base" aria-label="昵称" />
      ) : (
        <button onClick={() => setEditing(true)} title="点击修改昵称" className="truncate text-lg font-semibold text-t1 transition-colors hover:text-teal">
          {nickname || "旅人"}
        </button>
      )}
      <p className={clsx("mt-1 text-xs", err ? "text-ember" : "text-t3")}>{err ?? "点击昵称可以修改"}</p>
    </div>
  );
}

export function MySidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, logout } = useIdentity();
  const router = useRouter();
  const qc = useQueryClient();
  // 每次打开都取最新的（staleTime 0），不再额外 invalidate，避免同一时间请求两次
  const mine = useQuery({ queryKey: ["me", "stories"], queryFn: me.stories, enabled: open, staleTime: 0 });
  const plays = useQuery({ queryKey: ["me", "plays"], queryFn: me.plays, enabled: open, staleTime: 0 });

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[rgba(var(--scrim-rgb),0.55)] backdrop-blur-[6px] fade-in" />
        <Dialog.Content className="fixed bottom-4 right-4 top-4 z-50 flex w-[360px] flex-col overflow-hidden rounded-[22px] border border-[var(--glass-line)] bg-[var(--glass-solid)] outline-none"
          style={{ animation: "drawerin 240ms var(--ease) both", boxShadow: "0 24px 60px var(--shadow)" }}>
          <Dialog.Title className="sr-only">我的</Dialog.Title>
          <Dialog.Description className="sr-only">我的作品和玩过的故事</Dialog.Description>
          <div className="flex items-start gap-4 border-b border-line px-6 py-6">
            <GuestAvatar name={user?.nickname || user?.username || ""} size={48} />
            <Nickname />
            <Dialog.Close asChild>
              <button aria-label="关闭" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-[var(--field-line)] bg-chip text-t2 transition-colors hover:text-t1"><X size={16} strokeWidth={1.6} /></button>
            </Dialog.Close>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-6">
            <section>
              <h3 className="mb-3 text-xs font-normal text-t3">我的作品</h3>
              {mine.isLoading && <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>}
              {mine.data && mine.data.length === 0 && (
                <EmptyState title="你还没有讲过故事" className="py-6">
                  <button onClick={() => go("/#idea")} className="text-sm font-medium text-teal hover:text-t1">回到大厅，从一句话开始</button>
                </EmptyState>
              )}
              <ul className="space-y-1">
                {mine.data?.map((s) => {
                  const st = statusLabel(s);
                  return (
                    <li key={s.id}>
                      <button onClick={() => go(s.published ? `/studio/${s.id}?view=data` : `/studio/${s.id}`)}
                        className="group flex w-full items-center gap-3 rounded-[14px] px-2 py-2 text-left transition-colors hover:bg-chip">
                        <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[10px]">
                          {s.cover_url
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={s.cover_url} alt="" className="h-full w-full object-cover" />
                            : <ArtPlaceholder seed={s.id} className="h-full w-full" shimmer={false} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-t1">{s.title || "未命名的故事"}</span>
                          <span className="mt-0.5 flex items-center gap-2 text-xs text-t3">
                            <span className={clsx("rounded-full px-2 text-[11px] font-medium leading-5", st.tone)}>{st.text}</span>
                            {s.published && <span className="num">游玩 {compact(s.plays)}</span>}
                            {s.has_unpublished_changes && <span className="text-t3">· 有未发布的修改</span>}
                            {!s.published && <span>{timeAgo(s.updated_at)}</span>}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="mt-8">
              <h3 className="mb-3 text-xs font-normal text-t3">玩过的故事</h3>
              {plays.data && plays.data.length === 0 && <p className="text-sm text-t3">还没有玩过故事。</p>}
              <ul className="space-y-1">
                {plays.data?.slice(0, 8).map((p) => (
                  <li key={p.story.id}>
                    <button onClick={() => go(`/play/${p.story.id}?src=direct`)}
                      className="group flex w-full items-center justify-between gap-3 rounded-[14px] px-2 py-2 text-left transition-colors hover:bg-chip">
                      <span className="truncate text-sm font-medium text-t1">{p.story.title}</span>
                      <span className="num shrink-0 text-xs text-t3">结局 {p.endings_reached}/{p.endings_total ?? "—"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className="mt-8">
              <Link href="/dashboard" onClick={onClose} className="btn-glass h-10 w-full gap-2 text-sm">
                <BarChart3 size={16} strokeWidth={1.5} /> 数据看板
              </Link>
            </section>
          </div>

          <div className="flex items-center justify-between border-t border-line px-6 py-4 text-xs text-t3">
            <span className="truncate">@{user?.username}{user?.email ? ` · ${user.email}` : ""}</span>
            <button className="shrink-0 text-t2 hover:text-bad" onClick={async () => {
              await logout();
              qc.clear();
              onClose();
              router.push("/");
            }}>退出登录</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
      <style>{`@keyframes drawerin { from { transform: translateX(24px); opacity: 0 } to { transform: none; opacity: 1 } }`}</style>
    </Dialog.Root>
  );
}

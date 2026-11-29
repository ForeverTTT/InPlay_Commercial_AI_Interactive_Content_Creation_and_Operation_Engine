"use client";
// 顶栏"⋯"菜单：可见性（公开 / 不公开 / 下架，立即生效，不需要重新发布）、重新生成、删除故事
import * as Menu from "@radix-ui/react-dropdown-menu";
import { useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Check, MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ui/Overlay";
import { characters as charApi, friendly, graph as graphApi, stories } from "@/lib/api";
import { refreshStoryLists } from "@/lib/queries";
import { useStudio } from "@/lib/store/studio";
import type { Visibility } from "@/lib/types";
import { remember } from "../ApiChoice";
import { stageAtLeast } from "../steps";

const item = "flex cursor-pointer select-none items-center justify-between gap-6 px-4 py-2 text-sm text-t2 outline-none data-[disabled]:cursor-not-allowed data-[disabled]:text-t3 data-[highlighted]:bg-bg2 data-[highlighted]:text-t1";

export function VisibilityMenu() {
  const router = useRouter();
  const qc = useQueryClient();
  const s = useStudio();
  const detail = s.detail;
  const [confirm, setConfirm] = useState<null | "delist" | "delete" | "regen-chars" | "regen-story">(null);
  const [busy, setBusy] = useState(false);
  if (!detail) return null;
  const published = !!detail.current_version;
  const generating = Object.keys(s.activeJobs).length > 0;

  async function setVis(v: Visibility) {
    try {
      await stories.patch(s.storyId!, { visibility: v });
      await Promise.all([s.refresh(), refreshStoryLists(qc)]);
      s.say(v === "public" ? "已公开到社区" : v === "unlisted" ? "已设为不公开，只能通过链接进入" : "已下架");
    } catch (e) {
      s.say(friendly(e), "warn");
    }
  }

  async function run() {
    setBusy(true);
    try {
      if (confirm === "delist") await setVis("delisted");
      if (confirm === "delete") {
        await stories.remove(s.storyId!);
        await refreshStoryLists(qc);
        router.push("/");
        return;
      }
      if (confirm === "regen-chars") {
        await remember(s.storyId!, s.detail?.settings, "characters");
        s.watchJob(await charApi.regenerate(s.storyId!));
      }
      if (confirm === "regen-story") {
        await remember(s.storyId!, s.detail?.settings, "storyline");
        s.watchJob(await graphApi.regenerate(s.storyId!));
      }
      await s.refresh();
    } catch (e) {
      s.say(friendly(e), "warn");
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  const copy = {
    delist: { title: "下架这个故事？", msg: "下架后社区和分享链接都打不开这个故事，已有的数据会保留。之后可以重新公开。", ok: "下架" },
    delete: { title: "删除这个故事？", msg: "删除后作品、发布版本和数据都会从你的列表中消失，不能恢复。", ok: "删除" },
    "regen-chars": { title: "重新生成角色？", msg: "现有的设定和角色会被替换成新的一组。", ok: "重新生成" },
    "regen-story": { title: "重新生成故事线？", msg: "地图上现有的节点和选项会被清空，按已确认的角色重新生成。", ok: "重新生成" },
  } as const;

  return (
    <>
      <Menu.Root>
        <Menu.Trigger aria-label="更多" className="inline-flex h-8 w-8 items-center justify-center text-t2 transition-colors hover:bg-bg2 hover:text-t1">
          <MoreHorizontal size={18} strokeWidth={1.5} />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="end" sideOffset={8} className="z-[60] min-w-[220px] rounded-[14px] border border-[var(--glass-line)] bg-[var(--glass-solid)] shadow-[0_10px_30px_var(--shadow)] py-1 fade-in">
            <Menu.Label className="tag px-4 pb-1 pt-2">可见性{published ? "" : "（发布后可设置）"}</Menu.Label>
            {([["public", "公开到社区"], ["unlisted", "不公开（只能通过链接）"], ["delisted", "下架"]] as const).map(([v, label]) => (
              <Menu.Item key={v} disabled={!published} className={clsx(item, v === "delisted" && "data-[highlighted]:text-ember")}
                onSelect={() => (v === "delisted" ? setConfirm("delist") : void setVis(v))}>
                {label}
                {published && detail.visibility === v && <Check size={14} strokeWidth={1.5} className="text-goldtext" />}
              </Menu.Item>
            ))}
            <Menu.Separator className="my-1 h-px bg-line" />
            <Menu.Item className={item} disabled={detail.characters_locked || generating} onSelect={() => setConfirm("regen-chars")}>重新生成角色</Menu.Item>
            <Menu.Item className={item} disabled={!detail.characters_locked || stageAtLeast(detail.stage, "storyline_confirmed") || generating}
              onSelect={() => setConfirm("regen-story")}>重新生成故事线</Menu.Item>
            <Menu.Separator className="my-1 h-px bg-line" />
            <Menu.Item className={clsx(item, "data-[highlighted]:text-ember")} onSelect={() => setConfirm("delete")}>删除故事</Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {confirm && (
        <ConfirmDialog open onClose={() => setConfirm(null)} title={copy[confirm].title} message={copy[confirm].msg}
          confirmText={copy[confirm].ok} danger={confirm === "delete" || confirm === "delist"} busy={busy} onConfirm={run} />
      )}
    </>
  );
}

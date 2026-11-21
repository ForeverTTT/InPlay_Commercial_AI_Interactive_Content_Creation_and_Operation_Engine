import type { QueryClient } from "@tanstack/react-query";

// 展示故事的列表：社区（首页精选在服务端取，见 app/page.tsx）、我的作品、我玩过的、数据看板、游玩记录里的卡片
const STORY_LISTS = [["community"], ["me"], ["overview"], ["community-card"], ["playable"], ["kb"]] as const;

/** 删除、发布、改可见性之后调用：所有展示故事的列表都重新取数，避免某一处还显示旧内容 */
export async function refreshStoryLists(qc: QueryClient) {
  await Promise.all(STORY_LISTS.map((queryKey) => qc.invalidateQueries({ queryKey: [...queryKey] })));
}

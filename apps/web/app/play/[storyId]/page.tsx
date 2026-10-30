"use client";
// 游玩（界面设计第 7 节）：/play/[storyId]?mode=live|preview&from=node:{id}&src=community|link
import { Suspense } from "react";
import { Player } from "@/components/player/Player";

export default function PlayPage({ params }: { params: { storyId: string } }) {
  return (
    <Suspense>
      <Player storyId={params.storyId} />
    </Suspense>
  );
}

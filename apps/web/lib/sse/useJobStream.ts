// SSE（工程架构设计 11.5）：fetch-event-source 带登录会话 cookie；断线后带 Last-Event-ID 续传；
// 收到 done 后关闭。重复的事件由 reducer 按实体 id 合并去重。
"use client";
import { fetchEventSource } from "@microsoft/fetch-event-source";
import { useEffect, useRef, useState } from "react";
import type { StreamEvent } from "@inplay/story-schema";

export type StreamStatus = "idle" | "open" | "retrying" | "closed";

class Done extends Error {}

export function streamJob(jobId: string, onEvent: (e: StreamEvent) => void, onStatus?: (s: StreamStatus) => void): () => void {
  const ctrl = new AbortController();
  let finished = false;
  void fetchEventSource(`/api/jobs/${jobId}/stream`, {
    signal: ctrl.signal,
    credentials: "same-origin", // 登录会话 cookie
    openWhenHidden: true,
    async onopen(res) {
      if (res.status === 404) throw new Done();
      if (!res.ok) throw new Error(`sse ${res.status}`);
      onStatus?.("open");
    },
    onmessage(msg) {
      if (!msg.data) return;
      let ev: StreamEvent;
      try {
        ev = JSON.parse(msg.data);
      } catch {
        return;
      }
      onEvent(ev);
      if (ev.type === "done") {
        finished = true;
        ctrl.abort();
      }
    },
    onclose() {
      if (!finished) throw new Error("closed early"); // 服务端 30 分钟主动断开：重连
    },
    onerror(err) {
      if (err instanceof Done || finished) throw err;
      onStatus?.("retrying");
      return 2000;
    },
  }).catch(() => undefined).finally(() => onStatus?.("closed"));
  return () => {
    finished = true;
    ctrl.abort();
  };
}

export function useJobStream(jobId: string | null, onEvent: (e: StreamEvent) => void): { status: StreamStatus } {
  const [status, setStatus] = useState<StreamStatus>("idle");
  const cb = useRef(onEvent);
  cb.current = onEvent;
  useEffect(() => {
    if (!jobId) return;
    return streamJob(jobId, (e) => cb.current(e), setStatus);
  }, [jobId]);
  return { status };
}

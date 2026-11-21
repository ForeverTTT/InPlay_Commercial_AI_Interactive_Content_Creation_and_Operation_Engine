// API 客户端（工程架构设计 11.2）：组件里不直接写 fetch，一律通过 lib/api。

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public details?: any,
  ) {
    super(message);
  }
}

// 接口文案（界面设计 4.6 的语气）。后端已经返回中文提示时优先用后端的
const FALLBACK: Record<string, string> = {
  unauthorized: "请先登录",
  invalid_credentials: "账号或密码不正确",
  code_invalid: "验证码不正确",
  username_taken: "这个用户名已经被用了",
  email_taken: "这个邮箱已经注册过了",
  rate_limited: "操作太频繁，请稍后再试",
  forbidden: "请求来源不被允许",
  not_found: "找不到这个故事",
  validation_error: "填写的内容不符合要求",
  revision_conflict: "故事刚被修改过，已为你刷新",
  characters_locked: "角色已经确认，不能再修改",
  stage_not_allowed: "现在还不能这样做",
  graph_rule_violation: "这个操作不符合故事地图的规则",
  confirm_blocked: "还有需要处理的地方",
  generation_in_progress: "故事正在成形，稍等片刻",
  job_already_running: "这一步正在进行中",
  kb_in_use: "还有故事引用了这个知识库",
  session_mismatch: "游玩身份不一致",
  upstream_error: "外部服务暂时不可用，再试一次",
  service_unavailable: "连接不太顺畅，再试一次",
  network: "连接中断，请检查网络后再试",
};

export function friendly(e: unknown): string {
  if (e instanceof ApiError) return e.message || FALLBACK[e.code] || "出了点问题，再试一次";
  return FALLBACK.network;
}

type Init = Omit<RequestInit, "body"> & { json?: unknown; retry?: boolean };

export async function api<T>(path: string, init: Init = {}): Promise<T> {
  // 身份在 httpOnly cookie 里，同源请求自动带上
  const headers: Record<string, string> = { ...(init.headers as any) };
  let body: BodyInit | undefined;
  if (init.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.json);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...init, headers, body, credentials: "same-origin" });
  } catch {
    throw new ApiError("network", FALLBACK.network, 0);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data = text ? safeJson(text) : undefined;
  if (!res.ok) {
    const err = data?.error;
    // 数据库连接偶尔被连接池断开 → 503；读请求自动重试一次
    if (res.status === 503 && (init.method ?? "GET") === "GET" && init.retry !== false) {
      await new Promise((r) => setTimeout(r, 600));
      return api<T>(path, { ...init, retry: false });
    }
    if (res.status === 401 && typeof window !== "undefined") window.dispatchEvent(new CustomEvent("inplay:unauthorized"));
    throw new ApiError(err?.code ?? "service_unavailable", err?.message ?? FALLBACK.service_unavailable, res.status, err?.details);
  }
  return data as T;
}

function safeJson(t: string) {
  try {
    return JSON.parse(t);
  } catch {
    return undefined;
  }
}

/** sendBeacon：页面关闭时补报埋点（同源 cookie 会一起带上） */
export function beacon(path: string, payload: unknown): boolean {
  try {
    const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
    return navigator.sendBeacon(`/api${path}`, blob);
  } catch {
    return false;
  }
}

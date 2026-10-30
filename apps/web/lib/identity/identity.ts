// 身份（登录版）：登录会话和访客身份都在 httpOnly cookie 里，前端 JS 读不到也不需要读。
// 这里只剩两件事：生成埋点事件 id；读取旧版（无登录）留在 localStorage 里的游客 ID，注册时把它名下的作品归到新账号。
const LEGACY_KEY = "inplay.player_id";
const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function uuidv4(): string {
  const c: Crypto = globalThis.crypto;
  if (typeof c.randomUUID === "function") return c.randomUUID();
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const newEventId = uuidv4;

/** 旧版游客 ID（注册成功后清掉，只认领一次） */
export function legacyGuestId(): string | null {
  try {
    const v = window.localStorage.getItem(LEGACY_KEY);
    return v && V4.test(v) ? v : null;
  } catch {
    return null;
  }
}

export function clearLegacyGuestId(): void {
  try {
    window.localStorage.removeItem(LEGACY_KEY);
  } catch { /* 忽略 */ }
}

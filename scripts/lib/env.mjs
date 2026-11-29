// 读取项目根目录的 .env（和 Python 端的解析规则一致：两个以上空格后的 # 是注释）
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export function loadEnv() {
  const file = path.join(ROOT, ".env");
  if (!fs.existsSync(file)) return null;
  const out = {};
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trimStart();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    const k = line.slice(0, i).trim();
    const v = line.slice(i + 1).split(/\s{2,}#/)[0].trim();
    out[k] = v;
  }
  return out;
}

export const REQUIRED = [
  ["DATABASE_URL_DIRECT", "Supabase 的 Session pooler 连接串（配置指南 2.2）"],
  ["REDIS_PASSWORD", "Redis 密码（配置指南第 4 节）"],
  ["REDIS_URL", "Redis 连接串"],
];
// LLM_BACKEND 选模型服务商（doc/InPlay_模型切换方案.md）；图片默认跟着它，也可以用 IMAGE_PROVIDER 单独指定
export const backendOf = (env) => (env.LLM_BACKEND || "openai").trim().toLowerCase();
const imageBackendOf = (env) => {
  const v = (env.IMAGE_PROVIDER || "auto").trim().toLowerCase();
  return v === "auto" ? backendOf(env) : v;
};
const KEY_OF = {
  openai: ["OPENAI_API_KEY", "OpenAI 的 API Key（LLM_BACKEND=openai，见 doc/InPlay_模型切换方案.md）"],
  openrouter: ["OPENROUTER_API_KEY", "OpenRouter 的 API Key（配置指南第 3 节）"],
  qwen: ["QWEN_API_KEY", "通义千问（DashScope）的 API Key（LLM_BACKEND=qwen）"],
};

// 真实模型模式下必须填的 Key：文字服务商的，加上生图服务商的（两者不同时）
export function requiredReal(env) {
  const need = new Set([backendOf(env), imageBackendOf(env)].filter((b) => KEY_OF[b]));
  return [...need].map((b) => KEY_OF[b]);
}

// 只读地校验当前服务商的 Key（不花钱）。返回 { ok, label }；连不上时 ok 为 null
export async function checkModelKey(env, timeout = 15000) {
  const backend = backendOf(env);
  try {
    if (backend === "openai" || backend === "qwen") {
      const base = backend === "qwen"
        ? (env.QWEN_BASE_URL || "https://dashscope.aliyuncs.com/compatible-mode/v1")
        : (env.OPENAI_BASE_URL || "https://api.openai.com/v1");
      const key = backend === "qwen" ? env.QWEN_API_KEY : env.OPENAI_API_KEY;
      const name = backend === "qwen" ? "千问" : "OpenAI";
      const r = await fetch(`${base}/models`, {
        headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(timeout) });
      return { ok: r.ok, label: r.ok ? `${name} Key 有效` : `${name} Key 校验失败（${r.status}）` };
    }
    const r = await fetch(`${env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1"}/key`, {
      headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}` }, signal: AbortSignal.timeout(timeout) });
    if (!r.ok) return { ok: false, label: `OpenRouter Key 校验失败（${r.status}）` };
    // limit 为 null 表示不限额；limit_remaining ≤ 0 时所有模型调用都会 403
    const d = (await r.json()).data ?? {};
    const left = d.limit == null ? null : d.limit_remaining ?? d.limit - (d.usage ?? 0);
    if (left == null) return { ok: true, label: "OpenRouter Key（不限额）" };
    return { ok: left > 0.5, label: `OpenRouter Key 剩余额度 $${left.toFixed(2)} / $${d.limit}${left <= 0.5 ? "（不够生成一个故事，请在 OpenRouter 后台提高额度）" : ""}` };
  } catch {
    return { ok: null, label: `连不上 ${backend === "openai" ? "OpenAI" : "OpenRouter"}，暂时没法校验 Key` };
  }
}

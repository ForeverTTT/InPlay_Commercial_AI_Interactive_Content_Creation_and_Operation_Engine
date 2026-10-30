// pnpm check-env：检查 .env 是否填全；--online 时再检查数据库、Redis、OpenRouter 能否连通（AC-M17-03）
import { spawnSync } from "node:child_process";
import net from "node:net";
import { loadEnv, REQUIRED, REQUIRED_REAL, ROOT } from "./lib/env.mjs";

export function checkEnv({ fake = false } = {}) {
  const env = loadEnv();
  const problems = [];
  if (!env) {
    problems.push("找不到 .env：请把 .env.example 复制为 .env 并填写（见 doc/InPlay_配置指南.md）");
    return { env: {}, problems };
  }
  const need = fake ? REQUIRED : [...REQUIRED, ...REQUIRED_REAL];
  for (const [k, why] of need) {
    const v = env[k] ?? "";
    if (!v || v.includes("<")) problems.push(`${k} 没有填写：${why}`);
  }
  if (env.DATABASE_URL_DIRECT && /db\.[a-z]{20}\.supabase\.co/.test(env.DATABASE_URL_DIRECT))
    problems.push("DATABASE_URL_DIRECT 用的是 Direct connection（只支持 IPv6），请改用 Session pooler（配置指南 2.2）");
  if (env.REDIS_URL && env.REDIS_PASSWORD && !env.REDIS_URL.includes(`:${env.REDIS_PASSWORD}@`))
    problems.push("REDIS_URL 里的密码和 REDIS_PASSWORD 不一致");
  if ((env.EMAIL_PROVIDER || "console") === "smtp")
    for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"])
      if (!env[k] || env[k].includes("<")) problems.push(`${k} 没有填写：EMAIL_PROVIDER=smtp 时需要（配置指南第 6 节）`);
  return { env, problems };
}

function tcp(host, port, timeout = 4000) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port });
    const done = (ok) => { s.destroy(); resolve(ok); };
    s.setTimeout(timeout, () => done(false));
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
  });
}

async function online(env) {
  const out = [];
  try {
    const u = new URL(env.DATABASE_URL_DIRECT);
    out.push([`数据库 ${u.hostname}:${u.port}`, await tcp(u.hostname, Number(u.port), 8000)]);
  } catch { out.push(["数据库连接串格式", false]); }
  out.push(["Redis 127.0.0.1:6379（pnpm dev 会自动启动）", await tcp("127.0.0.1", 6379)]);
  if (env.EMAIL_PROVIDER === "smtp" && env.SMTP_HOST)
    out.push([`邮件服务 ${env.SMTP_HOST}:${env.SMTP_PORT || 465}`, await tcp(env.SMTP_HOST, Number(env.SMTP_PORT || 465), 8000)]);
  else out.push(["邮件服务：EMAIL_PROVIDER=console（验证码只打印在后端日志里，适合本地开发）", true]);
  if (env.LLM_PROVIDER !== "fake" && env.OPENROUTER_API_KEY) {
    try {
      const r = await fetch(`${env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1"}/key`, {
        headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}` }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) out.push(["OpenRouter Key", false]);
      else {
        // limit 为 null 表示不限额；limit_remaining ≤ 0 时所有模型调用都会 403
        const d = (await r.json()).data ?? {};
        const left = d.limit == null ? null : d.limit_remaining ?? d.limit - (d.usage ?? 0);
        if (left == null) out.push(["OpenRouter Key（不限额）", true]);
        else out.push([`OpenRouter Key 剩余额度 $${left.toFixed(2)} / $${d.limit}${left <= 0.5 ? "（不够生成一个故事，请在 OpenRouter 后台提高额度）" : ""}`, left > 0.5]);
      }
    } catch { out.push(["OpenRouter Key", false]); }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/").replace(/^([A-Za-z]):/, "/$1:")}` ||
    process.argv[1]?.endsWith("check-env.mjs")) {
  const { env, problems } = checkEnv({ fake: process.argv.includes("--fake") });
  if (problems.length) {
    console.log("✗ .env 有问题：\n  - " + problems.join("\n  - "));
    process.exit(1);
  }
  console.log("✓ .env 已填全");
  if (process.argv.includes("--online")) {
    for (const [name, ok] of await online(env)) console.log(`${ok ? "✓" : "✗"} ${name}`);
  }
  void ROOT; void spawnSync;
}

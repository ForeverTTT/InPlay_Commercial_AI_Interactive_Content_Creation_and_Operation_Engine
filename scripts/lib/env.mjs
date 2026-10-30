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
export const REQUIRED_REAL = [["OPENROUTER_API_KEY", "OpenRouter 的 API Key（配置指南第 3 节）"]];

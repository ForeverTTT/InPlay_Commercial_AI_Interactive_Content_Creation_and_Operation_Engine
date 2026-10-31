// pnpm dev：检查 .env → 启动 Redis 容器 → 同时启动 web、api、BulkWorker、FastWorker（工程架构设计 14.2）
// 选项：--fake  不调用真实模型（LLM / 生图 / 审核都用假的，不花钱）
//       --no-web 只起后端
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { checkEnv } from "./check-env.mjs";
import { ROOT } from "./lib/env.mjs";

const args = process.argv.slice(2);
const fake = args.includes("--fake");
const { env, problems } = checkEnv({ fake });
if (problems.length) {
  console.error("✗ 启动前检查没通过：\n  - " + problems.join("\n  - ") + "\n详见 doc/InPlay_配置指南.md");
  process.exit(1);
}

// 真实模型模式：先看一眼 OpenRouter 额度。额度用完时所有生成都会失败，提前说清楚（不阻止启动，浏览和游玩照常可用）
if (!fake && env.LLM_PROVIDER !== "fake" && env.OPENROUTER_API_KEY) {
  try {
    const r = await fetch(`${env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1"}/key`, {
      headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}` }, signal: AbortSignal.timeout(10000) });
    const d = r.ok ? (await r.json()).data ?? {} : null;
    const left = d && d.limit != null ? d.limit_remaining ?? d.limit - (d.usage ?? 0) : null;
    if (!r.ok) console.warn(`\n⚠ OpenRouter Key 校验失败（${r.status}）：生成会失败，请检查 .env 里的 OPENROUTER_API_KEY\n`);
    else if (left != null && left <= 0.5)
      console.warn(`\n⚠ OpenRouter 额度只剩 $${left.toFixed(2)}（上限 $${d.limit}）：生成会提示"模型额度用完了"。\n` +
        "  请到 https://openrouter.ai 充值或在 Keys 页面提高上限；只想看界面可以用 pnpm dev --fake\n");
    else console.log(`OpenRouter 额度：${left == null ? "不限额" : `剩 $${left.toFixed(2)}`}`);
  } catch { console.warn("⚠ 连不上 OpenRouter，暂时没法确认额度"); }
}

// 上次没正常退出（关掉终端、会话中断）留下的本项目进程：先清理，否则端口被占、数据库连接名额被占
function stalePids() {
  if (process.platform !== "win32") return [];
  const script = "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'python.exe' -or $_.Name -eq 'node.exe' } | " +
    "ForEach-Object { [string]$_.ProcessId + '|' + $_.CommandLine }";
  const ps = spawnSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  const root = ROOT.toLowerCase();
  const ours = (cmd) => cmd.includes("app.main:create_app") || cmd.includes("app.workers.settings") ||
    (cmd.toLowerCase().includes(root) && /next[\\/]dist[\\/](server|bin)|next dev/i.test(cmd));
  return (ps.stdout || "").split(/\r?\n/).filter(Boolean)
    .map((l) => [Number(l.split("|")[0]), l.slice(l.indexOf("|") + 1)])
    .filter(([pid, cmd]) => pid && pid !== process.pid && ours(cmd))
    .map(([pid]) => pid);
}
const stale = stalePids();
if (stale.length) {
  console.log(`清理上次没有正常退出的 ${stale.length} 个进程……`);
  for (const pid of stale) spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
}

// Redis 密码写进一个不提交的配置文件（不放在容器命令行上，docker inspect 看不到）
fs.writeFileSync(path.join(ROOT, "infra", ".redis-secret.conf"), `requirepass ${env.REDIS_PASSWORD}\n`, { mode: 0o600 });

// Redis 容器
const docker = spawnSync("docker", ["info"], { stdio: "ignore", shell: true });
if (docker.status !== 0) {
  console.error("✗ Docker 没有运行：请先启动 Docker Desktop");
  process.exit(1);
}
const up = spawnSync("docker", ["compose", "--env-file", ".env", "-f", "infra/docker-compose.dev.yml", "up", "-d", "redis"],
  { cwd: ROOT, stdio: "inherit", shell: true });
if (up.status !== 0) process.exit(1);

const extra = fake ? { LLM_PROVIDER: "fake", IMAGE_PROVIDER: "fake", MODERATION_PROVIDER: "fake" } : {};
const childEnv = { ...process.env, ...extra, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8", FORCE_COLOR: "1",
  INPLAY_PARENT_PID: String(process.pid) };
const API = path.join(ROOT, "apps", "api");
const procs = [
  // --timeout-graceful-shutdown：重载时不等浏览器里还开着的进度流（SSE），否则旧进程一直挂着、新代码不生效
  ["api", "uv run uvicorn app.main:create_app --factory --port 8000 --reload --timeout-graceful-shutdown 3 --reload-dir app --reload-dir ../../packages/engine/inplay_engine", API, "\x1b[36m"],
  ["bulk", "uv run arq app.workers.settings.BulkWorker", API, "\x1b[35m"],
  ["fast", "uv run arq app.workers.settings.FastWorker", API, "\x1b[33m"],
];
if (!args.includes("--no-web")) procs.push(["web", "pnpm --filter web dev", ROOT, "\x1b[32m"]);

const children = [];
for (const [name, cmd, cwd, color] of procs) {
  const p = spawn(cmd, { cwd, env: childEnv, shell: true });
  const tag = `${color}[${name.padEnd(4)}]\x1b[0m `;
  const pipe = (stream, out) => {
    let buf = "";
    stream.on("data", (d) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const l of lines) if (l.trim()) out.write(tag + l + "\n");
    });
  };
  pipe(p.stdout, process.stdout);
  pipe(p.stderr, process.stderr);
  p.on("exit", (code) => console.log(`${tag}已退出（${code}）`));
  children.push(p);
}
console.log(`\n${fake ? "（fake 模式：不调用真实模型）" : "（真实模型：会产生 OpenRouter 费用）"}`);
console.log("启动中……数据库在东京，第一次连接要几秒。准备好后用浏览器打开 http://localhost:3000\n按 Ctrl+C 停止全部进程。\n");

// 预热：开发模式下 Next.js 第一次打开某个页面要现场编译几秒，看起来像"点了没反应"。
// 前端起来后在后台把主要页面先访问一遍（动态路由用占位 id，只为触发编译）
if (!args.includes("--no-web")) {
  const pages = ["/", "/dashboard", "/login", "/register", "/studio/warmup", "/play/warmup", "/dashboard/warmup", "/dashboard/plays/warmup"];
  const warm = async () => {
    for (let i = 0; i < 60; i++) {
      try { await fetch("http://localhost:3000/", { signal: AbortSignal.timeout(60000) }); break; }
      catch { await new Promise((r) => setTimeout(r, 2000)); }
    }
    for (const p of pages) {
      try { await fetch(`http://localhost:3000${p}`, { signal: AbortSignal.timeout(120000) }); } catch { /* 忽略 */ }
    }
    console.log("页面预热完成：第一次打开各页面不用再等编译");
  };
  setTimeout(() => void warm(), 3000);
}

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  for (const p of children) {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(p.pid), "/T", "/F"], { stdio: "ignore" });
    else p.kill("SIGTERM");
  }
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.on("SIGHUP", stop); // Windows 上关闭终端窗口
process.on("SIGBREAK", stop);
process.on("exit", () => { if (!stopping) for (const p of children) {
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(p.pid), "/T", "/F"], { stdio: "ignore" });
} });
void env;

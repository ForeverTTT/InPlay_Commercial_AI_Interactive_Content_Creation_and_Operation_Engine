// 正式运行：Redis、API（不热重载）、两个 worker、next start。
// 先在 apps/web 执行过 next build。systemd 用：node scripts/prod.mjs
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { checkEnv } from "./check-env.mjs";
import { ROOT } from "./lib/env.mjs";

const { env, problems } = checkEnv();
if (problems.length) {
  console.error("启动前检查没通过：\n  - " + problems.join("\n  - "));
  process.exit(1);
}

fs.writeFileSync(path.join(ROOT, "infra", ".redis-secret.conf"), `requirepass ${env.REDIS_PASSWORD}\n`, { mode: 0o600 });
const up = spawnSync("docker", ["compose", "--env-file", ".env", "-f", "infra/docker-compose.dev.yml", "up", "-d", "redis"],
  { cwd: ROOT, stdio: "inherit" });
if (up.status !== 0) process.exit(up.status ?? 1);

const API = path.join(ROOT, "apps", "api");
const childEnv = { ...process.env, ...env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8", NODE_ENV: "production" };
const specs = [
  ["api", "uv", ["run", "uvicorn", "app.main:create_app", "--factory", "--host", "127.0.0.1", "--port", "8000"], API],
  ["bulk", "uv", ["run", "arq", "app.workers.settings.BulkWorker"], API],
  ["fast", "uv", ["run", "arq", "app.workers.settings.FastWorker"], API],
  ["web", "pnpm", ["--filter", "web", "exec", "next", "start", "-H", "0.0.0.0", "-p", "3000"], ROOT],
];

const children = [];
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const p of children) {
    try { p.kill("SIGTERM"); } catch { /* 已经退出 */ }
  }
  setTimeout(() => process.exit(code), 500);
}

for (const [name, file, args, cwd] of specs) {
  const p = spawn(file, args, { cwd, env: childEnv });
  const tag = `[${name}] `;
  const pipe = (stream) => {
    let buf = "";
    stream.on("data", (d) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const l of lines) if (l.trim()) process.stdout.write(tag + l + "\n");
    });
  };
  pipe(p.stdout);
  pipe(p.stderr);
  p.on("error", (e) => {
    console.error(`${tag}${e.message}`);
    if (!stopping) stop(1);
  });
  p.on("exit", (c) => {
    console.log(`${tag}已退出（${c}）`);
    if (!stopping) stop(c ?? 1);
  });
  children.push(p);
}

console.log("正式运行：http://0.0.0.0:3000  API 只在本机 8000");
process.on("SIGTERM", () => stop(0));
process.on("SIGINT", () => stop(0));

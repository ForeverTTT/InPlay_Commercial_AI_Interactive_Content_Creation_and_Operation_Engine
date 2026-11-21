// pnpm test:api：启动本机临时 Postgres 17 + pgvector（testdb）→ 执行迁移 → 跑 API 集成测试（apps/api/tests）。不碰线上 Supabase。
// Docker Hub 连不上时在 .env 里设 TESTDB_IMAGE=docker.m.daocloud.io/pgvector/pgvector:pg17
import { spawnSync } from "node:child_process";
import { ROOT } from "./lib/env.mjs";

const DSN = "postgresql://postgres:inplay@127.0.0.1:55432/inplay_test";
const env = { ...process.env, PYTHONUTF8: "1" };
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", shell: true, env, ...opts });

console.log("▶ 启动 testdb");
if (run("docker", ["compose", "--env-file", ".env", "-f", "infra/docker-compose.dev.yml", "--profile", "test", "up", "-d", "testdb"]).status !== 0)
  process.exit(1);
let ready = false;
for (let i = 0; i < 40 && !ready; i++) {
  ready = spawnSync("docker", ["exec", "inplay-testdb-1", "pg_isready", "-U", "postgres"], { stdio: "ignore" }).status === 0;
  if (!ready) spawnSync(process.platform === "win32" ? "timeout" : "sleep", process.platform === "win32" ? ["/t", "1", "/nobreak"] : ["1"], { stdio: "ignore", shell: true });
}
if (!ready) {
  console.error("✗ testdb 没有启动");
  process.exit(1);
}
console.log("▶ 迁移");
if (run("uv", ["run", "python", "scripts/migrate.py", "--dsn", DSN]).status !== 0) process.exit(1);
console.log("▶ API 集成测试");
process.exit(run("uv", ["run", "pytest", "-q", "apps/api/tests"]).status ?? 1);

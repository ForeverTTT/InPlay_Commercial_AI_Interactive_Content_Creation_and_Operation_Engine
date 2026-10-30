// pnpm bootstrap：第一次使用前运行 —— 安装依赖 + 数据库迁移 + 种子数据（示范故事）
import { spawnSync } from "node:child_process";
import { checkEnv } from "./check-env.mjs";
import { ROOT } from "./lib/env.mjs";

function run(title, cmd, args) {
  console.log(`\n▶ ${title}`);
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", shell: true, env: { ...process.env, PYTHONUTF8: "1" } });
  if (r.status !== 0) {
    console.error(`✗ ${title}失败`);
    process.exit(r.status ?? 1);
  }
}

const { problems } = checkEnv({ fake: true });
if (problems.length) {
  console.error("✗ .env 有问题：\n  - " + problems.join("\n  - "));
  process.exit(1);
}
run("安装 Python 依赖", "uv", ["sync"]);
run("安装前端依赖", "pnpm", ["install"]);
run("数据库迁移", "uv", ["run", "python", "scripts/migrate.py"]);
run("写入示范故事", "uv", ["run", "python", "scripts/seed.py"]);
console.log("\n✓ 准备完成。运行 pnpm dev 启动，然后打开 http://localhost:3000");

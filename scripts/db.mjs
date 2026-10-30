// pnpm db:migrate / pnpm db:seed
import { spawnSync } from "node:child_process";
import { ROOT } from "./lib/env.mjs";

const cmd = process.argv[2];
const scripts = { migrate: "scripts/migrate.py", seed: "scripts/seed.py" };
if (!scripts[cmd]) {
  console.error("用法：node scripts/db.mjs migrate|seed");
  process.exit(1);
}
const r = spawnSync("uv", ["run", "python", scripts[cmd], ...process.argv.slice(3)], {
  cwd: ROOT, stdio: "inherit", shell: true, env: { ...process.env, PYTHONUTF8: "1" } });
process.exit(r.status ?? 1);

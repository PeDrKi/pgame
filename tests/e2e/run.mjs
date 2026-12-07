// Chạy toàn bộ kiểm thử tự động: dựng máy chủ thử cô lập (dữ liệu riêng), chạy từng kịch bản, in bảng kết quả.
//
//   npm run e2e                      chạy tất cả (build lại trước)
//   npm run e2e -- --only run,db     chỉ chạy một vài kịch bản (khớp tên chứa chuỗi)
//   npm run e2e -- --skip-build      bỏ qua bước build (khi dist đã mới)
//   npm run e2e -- --list            liệt kê kịch bản
//   npm run e2e -- --keep            để máy chủ thử chạy sau khi xong (debug)
//
// Máy chủ thử dùng cổng E2E_PORT (mặc định 8799) và thư mục dữ liệu .e2e-state, không đụng tới dữ liệu của `npm run dev`.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome } from "./lib/env.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const PORT = Number(process.env.E2E_PORT ?? 8799);
const BASE = `http://localhost:${PORT}`;
const STATE = join(ROOT, ".e2e-state");
const OUT = join(ROOT, ".e2e-out");
const isWin = process.platform === "win32";
const npx = isWin ? "npx.cmd" : "npx";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- danh sách kịch bản ----
const manifest = JSON.parse((await import("node:fs")).readFileSync(join(HERE, "manifest.json"), "utf8"));
let specs = manifest.filter((s) => !s.disabled);
const only = opt("only")?.split(",").filter(Boolean);
if (only) specs = manifest.filter((s) => only.some((o) => s.name.includes(o)));
if (flag("list")) { for (const s of manifest) console.log(`${s.disabled ? "(tắt) " : ""}${s.name.padEnd(14)} ${s.kind.padEnd(8)} ${s.note ?? ""}`); process.exit(0); }

function sh(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { cwd: ROOT, encoding: "utf8", shell: isWin, ...opts });
  if (r.status !== 0) { console.error(r.stdout, r.stderr); throw new Error(`Lệnh thất bại: ${cmd} ${argv.join(" ")}`); }
  return r;
}

if (specs.some((s) => s.kind === "browser")) {
  try { console.log("Trình duyệt:", findChrome()); } catch (e) { console.error(e.message); process.exit(2); }
}
if (!flag("skip-build")) { console.log("Build giao diện…"); sh(npx, ["vite", "build"], { stdio: "pipe" }); }
rmSync(STATE, { recursive: true, force: true });
rmSync(OUT, { recursive: true, force: true });
for (const d of ["dl/out", "dl/rep", "dl/x", "shots", "logs"]) mkdirSync(join(OUT, d), { recursive: true });
for (const f of readdirSync(join(HERE, "fixtures"))) if (f !== "sample") cpSync(join(HERE, "fixtures", f), join(OUT, "dl", f));
cpSync(join(HERE, "fixtures", "sample"), join(OUT, "sample"), { recursive: true });
cpSync(join(ROOT, "templates", "mau-de-thi.xlsx"), join(OUT, "dl/x/mau-de-thi.xlsx"));

console.log("Áp migration cho dữ liệu thử…");
sh(npx, ["wrangler", "d1", "migrations", "apply", "quiz-db", "--local", "--persist-to", STATE], { stdio: "pipe", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });

console.log(`Bật máy chủ thử ở ${BASE}…`);
const server = spawn(npx, ["wrangler", "dev", "--port", String(PORT), "--persist-to", STATE, "--var", "HOST_SECRET:dev-secret", "--var", "HOST_SECRET_2:dev-secret-2"], {
  cwd: ROOT, shell: isWin, env: { ...process.env, WRANGLER_SEND_METRICS: "false", NO_COLOR: "1" }, detached: !isWin, stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d)); server.stderr.on("data", (d) => (serverLog += d));
const stop = () => {
  if (flag("keep")) { console.log(`Máy chủ thử vẫn chạy ở ${BASE} (pid ${server.pid}).`); return; }
  try { if (isWin) spawnSync("taskkill", ["/pid", String(server.pid), "/t", "/f"]); else process.kill(-server.pid, "SIGTERM"); } catch { /* đã tắt */ }
};
process.on("SIGINT", () => { stop(); process.exit(130); });
let up = false;
for (let i = 0; i < 90 && !up; i++) { await sleep(1000); try { await fetch(`${BASE}/api/quizzes`); up = true; } catch { /* chưa lên */ } }
if (!up) { console.error("Máy chủ thử không lên được:\n" + serverLog.slice(-2000)); stop(); process.exit(2); }
await sleep(1500);

const env = { ...process.env, E2E_BASE: BASE, E2E_STATE: STATE, BASE, HOST_SECRET: "dev-secret", HOST_SECRET_2: "dev-secret-2" };
const results = [];
for (const s of specs) {
  const file = s.kind === "browser" ? join(HERE, "specs", `${s.name}.mjs`) : join(ROOT, "scripts", `${s.name}.mjs`);
  if (!existsSync(file)) { results.push({ name: s.name, ok: false, ms: 0, why: "thiếu file" }); continue; }
  const argv = s.kind === "browser" ? [file, OUT] : [file, BASE, ...(s.args ?? [])];
  const t0 = Date.now();
  process.stdout.write(`▶ ${s.name.padEnd(14)} `);
  const r = await new Promise((res) => {
    const c = spawn(process.execPath, argv, { cwd: ROOT, env });
    let out = ""; const add = (d) => (out += d);
    c.stdout.on("data", add); c.stderr.on("data", add);
    const timer = setTimeout(() => { c.kill("SIGKILL"); out += "\n[quá thời gian]"; }, (s.timeoutSec ?? 300) * 1000);
    c.on("close", (code) => { clearTimeout(timer); res({ code, out }); });
  });
  writeFileSync(join(OUT, "logs", `${s.name}.log`), r.out);
  const pass = new RegExp(s.pass ?? "Vấn đề: không có|Tất cả kiểm tra đạt|^OK", "m").test(r.out);
  const bad = /^\s+✗|Vấn đề:\s*(\[|$)|\[quá thời gian\]/m.test(r.out) && !(s.allowBad);
  const ok = r.code === 0 && pass && !bad;
  results.push({ name: s.name, ok, ms: Date.now() - t0, why: ok ? "" : (r.out.trim().split("\n").slice(-3).join(" | ").slice(0, 220)) });
  console.log(ok ? `đạt (${((Date.now() - t0) / 1000).toFixed(0)}s)` : "HỎNG");
}
writeFileSync(join(OUT, "logs", "server.log"), serverLog);
stop();
console.log("\n" + "─".repeat(60));
for (const r of results) console.log(`${r.ok ? "✓" : "✗"} ${r.name.padEnd(14)} ${r.ok ? "" : r.why}`);
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} đạt. Nhật ký từng kịch bản: ${OUT}${isWin ? "\\" : "/"}logs`);
process.exit(failed.length ? 1 : 0);

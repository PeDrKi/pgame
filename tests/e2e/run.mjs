// Chạy toàn bộ kiểm thử tự động: dựng máy chủ thử cô lập (dữ liệu riêng), chạy các kịch bản, in bảng kết quả.
//
//   npm run e2e                      chạy tất cả (build lại trước), song song theo số lõi CPU
//   npm run e2e -- --jobs 4          chạy song song 4 luồng (mỗi luồng một máy chủ thử + dữ liệu riêng); --jobs 1 = tuần tự
//   npm run e2e -- --only run,db     chỉ chạy một vài kịch bản (khớp tên chứa chuỗi)
//   npm run e2e -- --skip-build      bỏ qua bước build (khi dist đã mới)
//   npm run e2e -- --retries 0       không thử lại kịch bản hỏng (mặc định thử lại 1 lần khi chạy song song, và ghi rõ "đạt sau thử lại")
//   npm run e2e -- --list            liệt kê kịch bản
//   npm run e2e -- --keep            để máy chủ thử chạy sau khi xong (debug)
//
// Luồng i dùng cổng E2E_PORT+i (mặc định 8799…), dữ liệu .e2e-state/w<i> và thư mục kết quả .e2e-out/w<i>; không đụng tới dữ liệu của `npm run dev`.
// Kịch bản chạy lâu nhất được phát trước (thời gian lần chạy trước lưu ở tests/e2e/.timings.json) để các luồng xong gần cùng lúc.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome } from "./lib/env.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const PORT0 = Number(process.env.E2E_PORT ?? 8799);
const STATE = join(ROOT, ".e2e-state");
const OUT = join(ROOT, ".e2e-out");
const TIMINGS = join(HERE, ".timings.json");
const isWin = process.platform === "win32";
const npx = isWin ? "npx.cmd" : "npx";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- danh sách kịch bản ----
const manifest = JSON.parse(readFileSync(join(HERE, "manifest.json"), "utf8"));
let specs = manifest.filter((s) => !s.disabled);
const only = opt("only")?.split(",").filter(Boolean);
if (only) specs = manifest.filter((s) => only.some((o) => s.name.includes(o)));
if (flag("list")) { for (const s of manifest) console.log(`${s.disabled ? "(tắt) " : ""}${s.name.padEnd(14)} ${s.kind.padEnd(8)} ${s.note ?? ""}`); process.exit(0); }

// ---- số luồng ----
const auto = Math.max(1, Math.min(4, Math.floor(cpus().length / 2)));
const JOBS = Math.max(1, Math.min(Number(opt("jobs") ?? process.env.E2E_JOBS ?? auto) || auto, specs.length || 1, 8));
const RETRIES = Number(opt("retries") ?? (JOBS > 1 ? 1 : 0));

function sh(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { cwd: ROOT, encoding: "utf8", shell: isWin, ...opts });
  if (r.status !== 0) { console.error(r.stdout, r.stderr); throw new Error(`Lệnh thất bại: ${cmd} ${argv.join(" ")}`); }
  return r;
}
const shAsync = (cmd, argv, opts = {}) => new Promise((res, rej) => {
  const c = spawn(cmd, argv, { cwd: ROOT, shell: isWin, ...opts }); let out = "";
  c.stdout?.on("data", (d) => (out += d)); c.stderr?.on("data", (d) => (out += d));
  c.on("close", (code) => (code === 0 ? res(out) : rej(new Error(`Lệnh thất bại: ${cmd} ${argv.join(" ")}\n${out.slice(-1500)}`))));
});

if (specs.some((s) => s.kind === "browser")) {
  try { console.log("Trình duyệt:", findChrome()); } catch (e) { console.error(e.message); process.exit(2); }
}
if (!flag("skip-build")) { console.log("Build giao diện…"); sh(npx, ["vite", "build"], { stdio: "pipe" }); }
rmSync(STATE, { recursive: true, force: true });
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "logs"), { recursive: true });

// ---- luồng (mỗi luồng: máy chủ thử + dữ liệu + thư mục kết quả riêng) ----
const workers = [];
function prepWorker(i) {
  const w = { i, port: PORT0 + i, base: `http://localhost:${PORT0 + i}`, state: join(STATE, `w${i}`), out: join(OUT, `w${i}`), server: null, log: "" };
  for (const d of ["dl/out", "dl/rep", "dl/x", "shots"]) mkdirSync(join(w.out, d), { recursive: true });
  for (const f of readdirSync(join(HERE, "fixtures"))) if (f !== "sample") cpSync(join(HERE, "fixtures", f), join(w.out, "dl", f));
  cpSync(join(HERE, "fixtures", "sample"), join(w.out, "sample"), { recursive: true });
  cpSync(join(ROOT, "templates", "mau-de-thi.xlsx"), join(w.out, "dl/x/mau-de-thi.xlsx"));
  return w;
}
const stopWorker = (w) => {
  if (!w.server) return;
  try { if (isWin) spawnSync("taskkill", ["/pid", String(w.server.pid), "/t", "/f"]); else process.kill(-w.server.pid, "SIGTERM"); } catch { /* đã tắt */ }
};
const stopAll = () => {
  if (flag("keep")) { for (const w of workers) console.log(`Máy chủ thử vẫn chạy ở ${w.base} (pid ${w.server?.pid}).`); return; }
  workers.forEach(stopWorker);
};
process.on("SIGINT", () => { stopAll(); process.exit(130); });
process.on("SIGTERM", () => { stopAll(); process.exit(143); });

async function startWorker(w) {
  await shAsync(npx, ["wrangler", "d1", "migrations", "apply", "quiz-db", "--local", "--persist-to", w.state], { env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
  w.server = spawn(npx, ["wrangler", "dev", "--port", String(w.port), "--inspector-port", String(w.port + 100), "--persist-to", w.state, "--var", "HOST_SECRET:dev-secret", "--var", "HOST_SECRET_2:dev-secret-2", "--var", "PURGE_INTERVAL_MIN:0"], {
    cwd: ROOT, shell: isWin, env: { ...process.env, WRANGLER_SEND_METRICS: "false", NO_COLOR: "1" }, detached: !isWin, stdio: ["ignore", "pipe", "pipe"],
  });
  w.server.stdout.on("data", (d) => (w.log += d)); w.server.stderr.on("data", (d) => (w.log += d));
  let up = false;
  for (let i = 0; i < 90 && !up; i++) { await sleep(1000); try { await fetch(`${w.base}/api/quizzes`); up = true; } catch { /* chưa lên */ } }
  if (!up) throw new Error(`Máy chủ thử ${w.base} không lên được:\n` + w.log.slice(-2000));
  await sleep(1000);
  // làm nóng: gọi vài đường dẫn để lần đầu không bị chậm (lần chạy đầu tiên của Durable Object/D1 thường chậm hơn hẳn)
  for (const path of ["/api/quizzes", "/", "/host"]) { try { await fetch(`${w.base}${path}`); } catch { /* bỏ qua */ } }
}

console.log(`Áp migration và bật ${JOBS} máy chủ thử (cổng ${PORT0}${JOBS > 1 ? `–${PORT0 + JOBS - 1}` : ""})…`);
for (let i = 0; i < JOBS; i++) workers.push(prepWorker(i));
try { await Promise.all(workers.map(startWorker)); } catch (e) { console.error(e.message); stopAll(); process.exit(2); }

// ---- hàng đợi: kịch bản lâu nhất phát trước ----
let timings = {}; try { timings = JSON.parse(readFileSync(TIMINGS, "utf8")); } catch { /* chưa có */ }
const est = (s) => timings[s.name] ?? (s.timeoutSec ? s.timeoutSec / 2 : 40);
const queue = [...specs].sort((a, b) => est(b) - est(a));
const results = [];
const newTimings = { ...timings };

function runOnce(s, w) {
  const file = s.kind === "browser" ? join(HERE, "specs", `${s.name}.mjs`) : join(ROOT, "scripts", `${s.name}.mjs`);
  if (!existsSync(file)) return Promise.resolve({ ok: false, out: "thiếu file", ms: 0 });
  const argv = s.kind === "browser" ? [file, w.out] : [file, w.base, ...(s.args ?? [])];
  const env = { ...process.env, E2E_BASE: w.base, E2E_STATE: w.state, BASE: w.base, HOST_SECRET: "dev-secret", HOST_SECRET_2: "dev-secret-2" };
  const t0 = Date.now();
  return new Promise((res) => {
    const c = spawn(process.execPath, argv, { cwd: ROOT, env });
    let out = ""; const add = (d) => (out += d);
    c.stdout.on("data", add); c.stderr.on("data", add);
    const timer = setTimeout(() => { c.kill("SIGKILL"); out += "\n[quá thời gian]"; }, (s.timeoutSec ?? 300) * 1000);
    c.on("close", (code) => {
      clearTimeout(timer);
      const pass = new RegExp(s.pass ?? "Vấn đề: không có|Tất cả kiểm tra đạt|^OK", "m").test(out);
      const bad = /^\s+✗|Vấn đề:\s*(\[|$)|\[quá thời gian\]/m.test(out) && !s.allowBad;
      res({ ok: code === 0 && pass && !bad, out, ms: Date.now() - t0 });
    });
  });
}

const t00 = Date.now();
async function lane(w) {
  while (queue.length) {
    const s = queue.shift();
    let r, tries = 0;
    do { r = await runOnce(s, w); tries++; if (!r.ok && tries <= RETRIES) writeFileSync(join(OUT, "logs", `${s.name}.attempt${tries}.log`), r.out); } while (!r.ok && tries <= RETRIES);
    writeFileSync(join(OUT, "logs", `${s.name}.log`), r.out);
    if (r.ok) newTimings[s.name] = Math.round(r.ms / 1000);
    const res = { name: s.name, ok: r.ok, ms: r.ms, tries, w: w.i, why: r.ok ? "" : r.out.trim().split("\n").slice(-3).join(" | ").slice(0, 220) };
    results.push(res);
    console.log(`${r.ok ? "✓" : "✗"} ${s.name.padEnd(14)} ${r.ok ? `đạt (${(r.ms / 1000).toFixed(0)}s)${tries > 1 ? " — đạt sau khi thử lại, xem logs/" + s.name + ".attempt1.log" : ""}` : "HỎNG"}${JOBS > 1 ? `  [luồng ${w.i}]` : ""}`);
  }
}
await Promise.all(workers.map(lane));
for (const w of workers) writeFileSync(join(OUT, "logs", `server-w${w.i}.log`), w.log);
if (!only) { try { writeFileSync(TIMINGS, JSON.stringify(newTimings, null, 1)); } catch { /* không ghi được thì bỏ qua */ } }
stopAll();

results.sort((a, b) => specs.findIndex((x) => x.name === a.name) - specs.findIndex((x) => x.name === b.name));
console.log("\n" + "─".repeat(60));
for (const r of results) console.log(`${r.ok ? "✓" : "✗"} ${r.name.padEnd(14)} ${r.ok ? (r.tries > 1 ? "(đạt sau khi thử lại)" : "") : r.why}`);
const failed = results.filter((r) => !r.ok);
const flaky = results.filter((r) => r.ok && r.tries > 1);
const wall = ((Date.now() - t00) / 1000);
const cpu = results.reduce((a, r) => a + r.ms, 0) / 1000;
console.log(`\n${results.length - failed.length}/${results.length} đạt${flaky.length ? ` (${flaky.length} đạt sau khi thử lại: ${flaky.map((r) => r.name).join(", ")})` : ""}. Thời gian ${Math.floor(wall / 60)} phút ${Math.round(wall % 60)} giây với ${JOBS} luồng (tổng chạy tuần tự ≈ ${Math.round(cpu / 60)} phút). Nhật ký: ${OUT}${isWin ? "\\" : "/"}logs`);
process.exit(failed.length ? 1 : 0);

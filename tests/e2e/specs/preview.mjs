import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { writeFileSync, rmSync } from "node:fs";
import { execSync } from "node:child_process";
import { useSample } from "../lib/h.mjs";
const OUT = process.argv[2], K = "dev-secret";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const runSql = (text) => { const f = `${OUT}/pv.sql`; writeFileSync(f, text); try { execSync(`${D1} --file "${f}"`, { stdio: "pipe" }); } finally { rmSync(f, { force: true }); } };
const browser = await launchBrowser();
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const mk = async (w, h) => { const p = await browser.newPage(); await p.setViewport({ width: w, height: h, deviceScaleFactor: 2 }); p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text())); return p; };
const txt = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const pv = (p) => p.evaluate(() => document.querySelector(".previewov")?.innerText.replace(/\n+/g, " | ") ?? "");
const clickText = (p, sel, t) => p.evaluate((sel, t) => { const b = [...document.querySelectorAll(sel)].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (b) b.click(); return !!b; }, sel, t);
const login = async (p) => { await p.goto(`${BASE}/host`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForSelector('input[type="password"]', { timeout: 15000 }); await p.type('input[type="password"]', K); await p.keyboard.press("Enter"); await sleep(1500); await p.evaluate(() => document.querySelector(".tnav button").click()); await sleep(500); };
const api = async (path, init = {}) => (await fetch(BASE + path, { ...init, headers: { authorization: `Bearer ${K}`, "content-type": "application/json" } })).json();

const p = await mk(900, 1000);
const reqs = [];
p.on("request", (r) => { const u = r.url(); if (/\/api\/rooms|\/ws\/|\/api\/sessions/.test(u) || (r.method() !== "GET" && /\/api\//.test(u) && !/\/api\/login/.test(u))) reqs.push(r.method() + " " + u); });
await login(p);
await useSample(p); await sleep(900);

// 1) Chạy thử từ tab Tạo phòng
check(await clickText(p, ".actionbar button", "Chạy thử"), "thiếu nút Chạy thử ở tab Tạo phòng");
await sleep(500);
let t = await pv(p);
check(/Chạy thử đề|Chạy thử/.test(t) && /Không tạo phòng/.test(t), "không mở được chạy thử: " + t.slice(0, 200));
check(/Câu 1\/\d+/.test(t), "thiếu 'Câu 1/N': " + t.slice(0, 200));
const total = Number((/Câu 1\/(\d+)/.exec(t) ?? [])[1] ?? 0);
await (await p.$(".previewov")).screenshot({ path: `${OUT}/a0-pv-question.png` });
// Chọn bằng phím (không cần Shift), xem kết quả, Enter sang câu sau
await p.keyboard.press("KeyA"); await sleep(300);
t = await pv(p);
check(/Đúng!|Chưa đúng/.test(t) && /\+\d+/.test(t), "chọn A chưa ra kết quả: " + t.slice(0, 300));
check(/Đáp án đúng/.test(t), "kết quả phải hiện đáp án đúng");
await (await p.$(".previewov")).screenshot({ path: `${OUT}/a1-pv-result.png` });
await p.keyboard.press("Enter"); await sleep(250);
t = await pv(p);
check(/Câu 2\//.test(t), "Enter phải sang câu 2: " + t.slice(0, 120));
await p.keyboard.press("ArrowLeft"); await sleep(250);
t = await pv(p);
check(/Câu 1\//.test(t) && /Đáp án đúng/.test(t), "← phải về câu 1 và vẫn thấy kết quả đã làm");
await p.keyboard.press("ArrowRight"); await sleep(200);
// bật "Hiện đáp án đúng" thì câu chưa làm cũng thấy đáp án
await clickText(p, ".previewov label", "Hiện đáp án đúng"); await sleep(200);
await p.keyboard.press("ArrowRight"); await sleep(200);
t = await pv(p);
check(/Câu 3\//.test(t) && /Đáp án đúng/.test(t), "bật hiện đáp án: câu chưa làm phải có đáp án đúng: " + t.slice(0, 160));
await clickText(p, ".previewov label", "Hiện đáp án đúng"); await sleep(100);
// làm hết bằng phím: câu nhiều đáp án thì bấm 1 rồi Enter (gửi), rồi Enter (tiếp)
for (let k = 0; k < total + 2; k++) {
  t = await pv(p);
  if (/Hết bài chạy thử/.test(t)) break;
  const done = await p.evaluate(() => !!document.querySelector(".previewov .verdict"));
  if (!done) {
    await p.keyboard.press("Digit1"); await sleep(120);
    const still = await p.evaluate(() => !document.querySelector(".previewov .verdict"));
    if (still) { await p.keyboard.press("Enter"); await sleep(150); } // câu nhiều đáp án: gửi
  }
  await p.keyboard.press("Enter"); await sleep(150);
  // Enter ở câu đã làm xong sang câu tiếp; nếu đang ở câu chưa làm thì vòng sau xử lý
}
await sleep(300);
t = await pv(p);
check(/Hết bài chạy thử/.test(t), "phải tới màn kết quả: " + t.slice(100, 700));
check(/Đúng \d+\/\d+ câu/.test(t), "thiếu 'Đúng x/N câu'");
await (await p.$(".previewov")).screenshot({ path: `${OUT}/a2-pv-end.png` });
await clickText(p, ".previewov button", "Làm lại từ đầu"); await sleep(250);
t = await pv(p);
check(/Câu 1\//.test(t) && !/Hết bài/.test(t), "Làm lại phải về câu 1");
// bật tính giờ: hiện số giây ở câu có giới hạn
await clickText(p, ".previewov label", "Tính giờ như thật"); await sleep(400);
const timerTxt = await p.$eval(".previewov .timer", (e) => e.textContent.trim());
check(/^(\d+|∞)$/.test(timerTxt), "đồng hồ lạ: " + timerTxt);
await p.keyboard.press("Escape"); await sleep(300);
check(!(await p.$(".previewov")), "Esc phải đóng chạy thử");
// Shift+P mở lại từ tab Tạo phòng
await p.keyboard.down("Shift"); await p.keyboard.press("KeyP"); await p.keyboard.up("Shift"); await sleep(300);
check(!!(await p.$(".previewov")), "Shift+P phải mở chạy thử");
await p.keyboard.press("Escape"); await sleep(200);
check(reqs.length === 0, "chạy thử không được tạo phòng/ghi dữ liệu: " + reqs.join(", "));

// 2) Kho bộ đề: Chạy thử + thống kê
const mkq = (t, c = "a") => ({ type: "single", prompt: t, options: [{ id: "a", text: "Đáp án A" }, { id: "b", text: "Đáp án B" }], correct: [c], timeLimitSec: 20, points: 100 });
const made = [];
for (const t of ["Đề thử PV 1", "Đề thử PV 2"]) made.push((await api("/api/quizzes", { method: "POST", body: JSON.stringify({ title: t, questions: [mkq("Câu một của " + t), mkq("Câu hai của " + t, "b"), mkq("Câu ba của " + t)] }) })).id);
await p.evaluate(() => document.querySelectorAll(".tnav button")[0].click()); await sleep(200);
const decks = (await api("/api/quizzes")).quizzes.filter((q) => !q.deleted_at && made.includes(q.id));
const deck = decks.find((q) => q.question_count >= 2) ?? decks[0];
const empty = decks.find((q) => q.id !== deck.id);
check(!!deck && !!empty, "cần ít nhất 2 đề trong kho để thử");
const full = await api(`/api/quizzes/${deck.id}`);
const prompts = full.questions.map((x) => x.prompt);
const snap = JSON.stringify(full.questions).replace(/'/g, "''");
const A = (c, ms) => JSON.stringify({ r: ["a"], c, ms, p: c ? 100 : 0 });
const now = Date.now();
const n = prompts.length;
const ses = (id, at, players) => `INSERT INTO sessions (id, owner_id, quiz_id, title, pin, settings, quiz_snapshot, question_count, played_count, player_count, created_at, finished_at) VALUES ('${id}','teacher','${deck.id}','t','000000','{}','${snap}',${n},${n},${players},${at},${at});`;
const ans = (fn) => "[" + prompts.map((_, i) => fn(i)).join(",") + "]";
const pl = (id, sid, score, answers) => `INSERT INTO players (id, session_id, nickname, score, rank, correct_count, answers) VALUES ('${id}','${sid}','${id}',${score},1,0,'${answers}');`;
runSql("DELETE FROM sessions WHERE id LIKE 'pvtest-%';\n" + [
  ses("pvtest-1", now - 4000, 2), pl("pvtest-a", "pvtest-1", 500, ans(() => A(1, 2000))), pl("pvtest-b", "pvtest-1", 0, ans((i) => (i === 0 ? A(1, 1000) : A(0, 5000)))),
  ses("pvtest-2", now - 1000, 1), pl("pvtest-c", "pvtest-2", 200, ans((i) => (i % 2 ? A(0, 3000) : A(1, 3000)))),
].join("\n"));
await p.evaluate(() => document.querySelectorAll(".tnav button")[1].click()); await sleep(1200);
t = await txt(p);
check(/Đã chơi 2 lần/.test(t), "thiếu chip 'Đã chơi 2 lần': " + t.slice(0, 400));
await clickText(p, ".playchip", "Đã chơi 2 lần"); await sleep(1200);
let st = await p.evaluate(() => document.querySelector(".deckstats")?.innerText.replace(/\n+/g, " | ") ?? "");
check(/Thống kê/.test(st) && /buổi đã chơi/.test(st) && /tỉ lệ đúng chung/.test(st), "hộp thống kê thiếu số liệu: " + st.slice(0, 300));
check(/Câu khó nhất/i.test(st) && /lượt đúng/.test(st), "thiếu danh sách câu khó nhất");
check(/^Thống kê|Thống kê:/.test(st) && /\b2\b/.test(st), "thiếu số buổi");
await (await p.$(".deckstats")).screenshot({ path: `${OUT}/b0-stats.png` });
await p.keyboard.press("Escape"); await sleep(300);
check(!(await p.$(".deckstats")), "Esc phải đóng thống kê");
// Menu ⋯ → Chạy thử của đề trong kho
const idx = decks.findIndex((q) => q.id === deck.id);
const opened = await p.evaluate((title) => {
  const li = [...document.querySelectorAll("li")].find((l) => l.querySelector(".qitem-title")?.textContent.trim() === title);
  const b = li?.querySelector(".more button"); if (b) b.click(); return !!b;
}, deck.title);
check(opened, "không mở được menu ⋯");
await sleep(200);
await clickText(p, ".more-menu button", "Chạy thử"); await sleep(900);
t = await pv(p);
check(/Câu 1\//.test(t) && t.includes(prompts[0].slice(0, 20)), "Chạy thử từ kho phải hiện câu đầu của đề: " + t.slice(0, 160));
await p.keyboard.press("Escape"); await sleep(250);
// Đề chưa chơi: Thống kê báo trống
await p.evaluate((title) => {
  const li = [...document.querySelectorAll("li")].find((l) => l.querySelector(".qitem-title")?.textContent.trim() === title);
  li?.querySelector(".more button")?.click();
}, empty.title);
await sleep(200);
await clickText(p, ".more-menu button", "Thống kê"); await sleep(900);
st = await p.evaluate(() => document.querySelector(".deckstats")?.innerText ?? "");
check(/chưa có buổi chơi nào/.test(st), "đề chưa chơi phải báo trống: " + st.slice(0, 200));
await p.keyboard.press("Escape"); await sleep(200);

// 3) Điện thoại
const m = await mk(390, 844); await login(m); await useSample(m); await sleep(900);
await clickText(m, ".actionbar button", "Chạy thử"); await sleep(500);
await m.keyboard.press("KeyB"); await sleep(300);
await (await m.$(".previewov")).screenshot({ path: `${OUT}/c0-pv-phone.png` });
check(await m.evaluate(() => { const o = document.querySelector(".previewov"); return o.scrollWidth <= o.clientWidth + 1; }), "chạy thử tràn ngang trên điện thoại");
await clickText(m, ".previewov button", "Đóng");
await sleep(200);
await m.evaluate(() => document.querySelectorAll(".tnav button")[1] ? 0 : 0);
runSql("DELETE FROM sessions WHERE id LIKE 'pvtest-%';");
for (const id of made) { await api(`/api/quizzes/${id}`, { method: "DELETE" }); await api(`/api/quizzes/${id}?purge=1`, { method: "DELETE" }); }
if (errs.length) console.log("Lỗi console:", errs.slice(0, 4)); else console.log("Lỗi console: không có");
await browser.close();
if (problems.length) { console.log("Vấn đề:\n- " + problems.join("\n- ")); process.exit(1); } else console.log("Vấn đề: không có");

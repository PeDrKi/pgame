// Dữ liệu cá nhân trên giao diện: thông báo thời hạn lưu ở màn hình vào phòng; ẩn danh báo cáo (hai bước, không hoàn lại); tab "Theo sinh viên" gộp điểm.
import { execSync } from "node:child_process";
import { BASE, launchBrowser } from "../lib/env.mjs";
import { scan } from "../lib/axe.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PERSIST = process.env.E2E_STATE ? ` --persist-to "${process.env.E2E_STATE}"` : "";
const K = "dev-secret", H = { authorization: `Bearer ${K}`, "content-type": "application/json" };
const b = await launchBrowser();
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const txt = (p) => p.evaluate(() => document.body.innerText);
const clickBtn = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button, a, [role=tab]")].find((x) => x.textContent.trim().startsWith(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const sql = (q) => JSON.parse(execSync(`npx wrangler d1 execute quiz-db --local${PERSIST} --json --command "${q}"`, { encoding: "utf8" }))[0].results;

// ── 1) Thông báo ở màn hình vào phòng
const quiz = [{ type: "single", prompt: "Câu 1", options: [{ id: "a", text: "Đúng" }, { id: "b", text: "Sai" }], correct: ["a"], timeLimitSec: null, points: 100 }];
const room = await (await fetch(`${BASE}/api/rooms`, { method: "POST", headers: H, body: JSON.stringify({ quiz, title: "privacy", settings: { mode: "live" } }) })).json();
const stu = await b.newPage(); await stu.setViewport({ width: 390, height: 800 }); stu.on("pageerror", (e) => errs.push(String(e)));
await stu.goto(`${BASE}/p/${room.pin}`); await stu.waitForSelector("#j-name"); await sleep(600);
let t = await txt(stu);
check(/chỉ giảng viên thấy/.test(t) && /tự xóa sau 365 ngày/.test(t), "thiếu thông báo thời hạn lưu: " + (t.match(/Họ tên và mã sinh viên.*/) || ["?"])[0]);
const ax = await scan(stu).catch(() => null);
if (ax) check(!ax.some((v) => ["serious", "critical"].includes(v.impact)), "màn hình vào phòng có lỗi tiếp cận: " + ax.map((v) => v.id).join(","));

// ── 2) Dữ liệu mẫu: hai buổi cùng một đề, cùng MSSV
// owner_id của giảng viên 1: tạo rồi xóa một danh sách lớp tạm để đọc ra (các kịch bản khác chạy cùng cơ sở dữ liệu nên không đoán từ dữ liệu có sẵn)
const tmp = await (await fetch(`${BASE}/api/rosters`, { method: "POST", headers: H, body: JSON.stringify({ name: "tmp-privacy", students: [{ sid: "21001234", name: "An Một" }] }) })).json();
const owner = sql(`SELECT owner_id FROM rosters WHERE id='${tmp.id}'`)[0].owner_id;
await fetch(`${BASE}/api/rosters/${tmp.id}`, { method: "DELETE", headers: H });
const snap = JSON.stringify(quiz).replace(/'/g, "''"); const now = Date.now();
const rows = [
  `DELETE FROM sessions WHERE id LIKE 'pv-%'`,
  `INSERT INTO sessions (id, owner_id, quiz_id, title, pin, settings, quiz_snapshot, question_count, played_count, player_count, created_at, finished_at) VALUES ('pv-1','${owner}','deckP','Buổi riêng tư 1','111111','{}','${snap}',1,1,1,${now - 2e6},${now - 1e6})`,
  `INSERT INTO sessions (id, owner_id, quiz_id, title, pin, settings, quiz_snapshot, question_count, played_count, player_count, created_at, finished_at) VALUES ('pv-2','${owner}','deckP','Buổi riêng tư 2','222222','{}','${snap}',1,1,1,${now - 1e5},${now - 5e4})`,
  `INSERT INTO players (id, session_id, nickname, student_name, student_id, score, rank, correct_count, answers) VALUES ('pv-1-a','pv-1','','Nguyễn Văn An','21001234',300,1,1,'[]')`,
  `INSERT INTO players (id, session_id, nickname, student_name, student_id, score, rank, correct_count, answers) VALUES ('pv-2-a','pv-2','','Nguyễn Văn An','21001234',500,1,1,'[]')`,
];
for (const q of rows) execSync(`npx wrangler d1 execute quiz-db --local${PERSIST} --command "${q.replace(/"/g, '\\"')}"`, { stdio: "pipe" });

const host = await b.newPage(); await host.setViewport({ width: 1100, height: 1000 }); host.on("pageerror", (e) => errs.push(String(e)));
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload();
await host.waitForSelector('input[type="password"]'); await host.type('input[type="password"]', K); await host.keyboard.press("Enter"); await sleep(1500);
await clickBtn(host, "Báo cáo"); await sleep(1200);

// ── 3) Tab Theo sinh viên
await clickBtn(host, "Theo sinh viên"); await sleep(1200);
check(await host.evaluate(() => document.querySelector('[role=tab][aria-selected="true"]')?.textContent.trim() === "Theo sinh viên"), "tab đang chọn phải có aria-selected");
await host.select('select[aria-label="Lọc theo đề"]', "deckP"); await sleep(1200); // lọc theo đề để không lẫn dữ liệu của kịch bản khác dùng chung cơ sở dữ liệu
t = await txt(host);
check(/2 buổi/.test(t), "lọc theo đề phải còn 2 buổi: " + t.slice(t.indexOf("Điểm theo sinh viên"), t.indexOf("Điểm theo sinh viên") + 200));
check(/21001234\s+Nguyễn Văn An\s+2\/2\s+800\s+400/.test(t), "phải gộp 300 + 500 = 800, TB 400, tham gia 2/2: " + t.slice(t.indexOf("MSSV"), t.indexOf("MSSV") + 200));
await host.type('input[aria-label="Tìm sinh viên"]', "khong-co"); await sleep(300);
check(/0\/1 sinh viên/.test(await txt(host)), "tìm không thấy phải báo 0/1");
await clickBtn(host, "Từng buổi"); await sleep(500);

// ── 4) Ẩn danh báo cáo (hai bước)
await host.evaluate(() => { const li = [...document.querySelectorAll("li.qitem")].find((x) => /Buổi riêng tư 2/.test(x.textContent)); [...li.querySelectorAll("button")].find((x) => /Xem báo cáo/.test(x.textContent)).click(); }); await sleep(1500);
t = await txt(host);
check(/Nguyễn Văn An/.test(t), "trước khi ẩn danh phải thấy họ tên");
await clickBtn(host, "Ẩn danh"); await sleep(300);
t = await txt(host);
check(/Ẩn danh báo cáo này\?/.test(t) && /vĩnh viễn/.test(t), "phải hỏi xác nhận trước khi ẩn danh");
check(await host.evaluate(() => /Ẩn danh vĩnh viễn/.test(document.activeElement?.textContent ?? "")), "nút xác nhận phải được focus");
await clickBtn(host, "Hủy"); await sleep(250);
check(!/Ẩn danh báo cáo này\?/.test(await txt(host)) && /Nguyễn Văn An/.test(await txt(host)), "Hủy phải giữ nguyên dữ liệu");
await clickBtn(host, "Ẩn danh"); await sleep(250);
await clickBtn(host, "Ẩn danh vĩnh viễn"); await sleep(1500);
t = await txt(host);
check(!/Nguyễn Văn An/.test(t) && !/21001234/.test(t), "sau khi ẩn danh không còn họ tên/MSSV: " + t.slice(0, 400));
check(/Đã ẩn danh/.test(t) && /Ẩn danh 1/.test(t), "phải có dấu hiệu đã ẩn danh và tên thay thế");
check(!(await host.evaluate(() => [...document.querySelectorAll("button")].some((x) => x.textContent.trim() === "Ẩn danh"))), "buổi đã ẩn danh không còn nút Ẩn danh");
execSync(`npx wrangler d1 execute quiz-db --local${PERSIST} --command "DELETE FROM sessions WHERE id LIKE 'pv-%'"`, { stdio: "pipe" });

check(errs.length === 0, "lỗi trang: " + errs.join("; "));
await b.close();
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Không có vấn đề");
process.exit(problems.length ? 1 : 0);

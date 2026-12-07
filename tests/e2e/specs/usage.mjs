import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { execSync } from "node:child_process";
import { useSample } from "../lib/h.mjs";
const OUT = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sql = (q) => execSync(`${D1} --command "${q.replace(/"/g, '\\"')}"`, { stdio: "pipe" });
const ins = (id, mode, players, played) => sql(`INSERT INTO sessions (id, owner_id, title, pin, settings, quiz_snapshot, question_count, played_count, player_count, created_at, finished_at) VALUES ('${id}', 'teacher', 't', '000000', json_object('mode','${mode}'), '[]', ${played}, ${played}, ${players}, ${Date.now()}, ${Date.now()})`);
sql("DELETE FROM sessions WHERE id LIKE 'usageui-%'");
const browser = await launchBrowser();
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const mk = async (w, h) => { const p = await browser.newPage(); await p.setViewport({ width: w, height: h, deviceScaleFactor: 2 }); p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text())); return p; };
const txt = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const clickText = (p, t) => p.evaluate((t) => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith(t) && !x.disabled); if (b) b.click(); return !!b; }, t);
const login = async (p) => { await p.goto(`${BASE}/host`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForSelector('input[type="password"]', {timeout: 15000}); await p.type('input[type="password"]', "dev-secret"); await p.keyboard.press("Enter"); await sleep(1500); await p.evaluate(() => document.querySelector(".tnav button").click()); await sleep(500); };

const p = await mk(900, 1000);
await login(p);
await useSample(p); await sleep(900);
let t = await txt(p);
check(/Hạn mức miễn phí hôm nay/.test(t), "thiếu thẻ hạn mức: " + t.slice(0, 200));
check(/Buổi này \+\d/.test(t), "thiếu dự báo buổi này");
check(/Số người dự kiến/.test(t), "thiếu ô số người dự kiến");
check(/Còn khoảng/.test(t), "mức ok phải có dòng còn khoảng N buổi");
const f1 = await p.$eval(".usagenums", (e) => e.innerText);
await p.$eval('.expect input', (e) => { e.focus(); e.select(); });
await p.keyboard.type("500"); await sleep(300);
const f2 = await p.$eval(".usagenums", (e) => e.innerText);
check(f1 !== f2, "đổi số người dự kiến phải đổi dự báo: " + f1 + " / " + f2);
await (await p.$(".usage")).screenshot({ path: `${OUT}/90-usage-ok.png` });
await p.reload(); await sleep(1500); await p.evaluate(() => document.querySelector(".tnav button").click()); await sleep(400);

// đẩy lên mức nguy hiểm bằng dữ liệu buổi chơi hôm nay
ins("usageui-1", "self", 200, 100); ins("usageui-2", "self", 200, 100); ins("usageui-3", "self", 100, 100);
await p.reload(); await sleep(1500); await p.evaluate(() => document.querySelector(".tnav button").click()); await sleep(500);
await useSample(p); await sleep(900);
t = await txt(p);
check(!!(await p.$(".usage.danger")), "phải ở mức nguy hiểm");
check(/Có thể vượt hạn mức miễn phí/.test(t), "thiếu cảnh báo nguy hiểm: " + t.slice(0, 300));
check(/đặt lại lúc \d{2}:\d{2}/.test(t), "thiếu giờ đặt lại");
await (await p.$(".usage")).screenshot({ path: `${OUT}/91-usage-danger.png` });
// vẫn tạo được phòng (cảnh báo không chặn) và thấy dải cảnh báo ở phòng chờ
await clickText(p, "Tạo phòng với");
await p.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 }).catch(() => check(false, "cảnh báo không được chặn việc tạo phòng"));
await sleep(1200);
check(!!(await p.$(".usage-banner.danger")), "thiếu dải cảnh báo ở phòng chờ");
await p.screenshot({ path: `${OUT}/92-usage-lobby.png` });
// điện thoại
const m = await mk(390, 844); await login(m); await useSample(m); await sleep(900);
await (await m.$(".usage")).screenshot({ path: `${OUT}/93-usage-phone.png` });
check(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "thẻ hạn mức làm tràn ngang trên điện thoại");
sql("DELETE FROM sessions WHERE id LIKE 'usageui-%'");
if (errs.length) console.log("Lỗi console:", errs.slice(0, 4)); else console.log("Lỗi console: không có");
await browser.close();
if (problems.length) { console.log("Vấn đề:\n- " + problems.join("\n- ")); process.exit(1); } else console.log("Vấn đề: không có");

import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { goEditor, useSample } from "../lib/h.mjs";
import fs from "node:fs";
import { who } from "../../../scripts/ident.mjs";
const SP = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const b = await launchBrowser();
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const click = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().includes(t)); if (x) x.click(); return !!x; }, t);
const errs = [];
const host = await b.newPage(); await host.setViewport({ width: 1100, height: 1000 });
host.on("pageerror", (e) => errs.push(String(e))); host.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload(); await sleep(400);
await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 1500));
await goEditor(host);

// 1) Lưu vào kho
await host.type('input[type="text"]', "Đề thử CSDL");
await click(host, "Dùng đề mẫu");
await click(host, "Lưu vào kho"); await sleep(1200);
let t = await text(host); console.log("1) sau khi lưu:", t.match(/✓[^|]*/)?.[0]);
check(/Đã lưu vào kho/.test(t), "không báo đã lưu");
check(await host.evaluate(() => [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Cập nhật đề"))), "nút không đổi sang 'Cập nhật'");
await host.screenshot({ path: `${SP}/shots/20-save.png` });

// 2) Kho: thấy đề; Dùng/sửa quay lại tab soạn với đúng nội dung
await host.click(".phead .btn.ghost"); await sleep(900);
t = await text(host); console.log("2) kho:", t.slice(t.indexOf("Kho bộ đề", 20), t.indexOf("Kho bộ đề", 20) + 120));
check(t.includes("Đề thử CSDL") && t.includes("5 câu"), "kho không hiện đề đã lưu");
await host.screenshot({ path: `${SP}/shots/21-library.png` });
await host.evaluate((lbl) => { const r = [...document.querySelectorAll(".qitem")].find((x) => x.textContent.includes("Đề thử CSDL")); [...r.querySelectorAll("button")].find((x) => x.textContent.includes(lbl)).click(); }, "Sửa"); await sleep(1000);
const ta = await host.evaluate(() => document.querySelector("textarea").value);
const title = await host.evaluate(() => document.querySelector('input[type="text"]').value);
console.log("   mở lại: tên =", title, "| dòng đầu:", ta.split("\n")[0]);
check(title === "Đề thử CSDL" && ta.startsWith("type,prompt,a,b,c,d,correct"), "mở đề từ kho không điền lại đúng");
check(/5 câu hợp lệ/.test(await text(host)), "đề mở từ kho không hợp lệ");

await host.click(".phead .btn.ghost"); await sleep(900);
await host.evaluate((lbl) => { const r = [...document.querySelectorAll(".qitem")].find((x) => x.textContent.includes("Đề thử CSDL")); [...r.querySelectorAll("button")].find((x) => x.textContent.includes(lbl)).click(); }, "Tạo phòng"); await sleep(1200);
// 3) Tạo phòng, học sinh chơi qua WebSocket, host kết thúc GIỮA câu 2
await click(host, "Tạo phòng với"); await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin = (await text(host)).match(/PIN[\s|]*(\d{6})/)[1];
const tok = (n) => Buffer.from(n.padEnd(24, "x")).toString("base64url");
const mk = async (nick) => { const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/ws/${pin}`); await new Promise((r) => (ws.onopen = r)); ws.msgs = []; ws.onmessage = (e) => ws.msgs.push(JSON.parse(e.data)); ws.send(JSON.stringify({ type: "join", ...who(nick), token: tok(nick) + "abcdefgh" })); return ws; };
const A = await mk("An"), B = await mk("Bình"); await sleep(800);
await host.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Bắt đầu") && !x.disabled), { timeout: 8000 });
await click(host, "Bắt đầu"); await sleep(1000);
A.send(JSON.stringify({ type: "answer", pos: 0, response: ["a"] })); B.send(JSON.stringify({ type: "answer", pos: 0, response: ["b"] })); await sleep(1500);
await host.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Câu tiếp") && !x.disabled), { timeout: 8000 });
await click(host, "Câu tiếp"); await sleep(1000);
A.send(JSON.stringify({ type: "answer", pos: 1, response: ["a"] })); await sleep(600); // Bình chưa trả lời câu 2
page: { let endMsg = ""; host.on("dialog", (d) => { endMsg = d.message(); d.accept(); }); await click(host, "Kết thúc"); await sleep(2500);
  console.log("   hộp xác nhận:", endMsg); check(/Còn 1 học sinh đang làm/.test(endMsg) && /Bình/.test(endMsg) && !/Sinh An/.test(endMsg), "hộp xác nhận phải nêu Bình chưa trả lời: " + endMsg); }

// 4) Báo cáo
console.log("3b) A nhận:", A.msgs.map((m) => m.type + (m.points !== undefined ? `(${m.points}đ)` : "")).join(", "));
await click(host, "Xem báo cáo"); await sleep(1500);
t = await text(host); console.log("4) danh sách báo cáo:", t.slice(t.indexOf("Báo cáo các buổi"), t.indexOf("Báo cáo các buổi") + 150));
check(t.includes("Đề thử CSDL") && /2 người/.test(t) && /2\/5 câu/.test(t), "danh sách báo cáo sai (cần 2 người, 2/5 câu vì kết thúc sớm)");
await click(host, "Xem báo cáo"); await sleep(1200);
t = await text(host); console.log("5) chi tiết:", t.slice(0, 420));
check(/2\/5[\s|]*câu/.test(t), "chi tiết thiếu số câu đã chơi");
await host.screenshot({ path: `${SP}/shots/22-report.png`, fullPage: true });
check(/Hạng/i.test(t) && t.includes("An") && t.includes("Bình"), "bảng điểm thiếu người");
// tải CSV
const client = await host.createCDPSession();
fs.mkdirSync(`${SP}/dl/rep`, { recursive: true });
await client.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: `${SP}/dl/rep`, eventsEnabled: false });
await click(host, "CSV"); await sleep(1500);
const f = fs.readdirSync(`${SP}/dl/rep`).find((x) => x.startsWith("bao-cao-"));
const csv = f ? fs.readFileSync(`${SP}/dl/rep/${f}`, "utf8") : "";
console.log("6) CSV:\n" + csv.replace("﻿", ""));
check(csv.startsWith("﻿") && /không trả lời/.test(csv) && /Câu 2/.test(csv) && !/Câu 3/.test(csv), "CSV sai");
console.log("Lỗi console:", errs.length ? errs : "không có");
console.log("Vấn đề:", problems.length ? problems : "không có");
await b.close(); process.exit(0);

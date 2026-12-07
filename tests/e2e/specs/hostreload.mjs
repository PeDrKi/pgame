import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { goEditor, useSample, fillJoin } from "../lib/h.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const problems = [];
const host = await b.newPage(); await host.setViewport({ width: 1100, height: 900 });
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload(); await sleep(300);
await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 1500));
await useSample(host);
await host.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Tạo phòng với")).click());
await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin = (await text(host)).match(/PIN[\s|]*(\d{6})/)[1];
const c = await b.createBrowserContext(); const p = await c.newPage(); await p.setViewport({ width: 390, height: 780 });
await p.goto(`${BASE}/p/${pin}`); await p.waitForSelector("#j-name"); await fillJoin(p, "Lan");
await p.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Vào chơi") && !x.disabled)); await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Vào chơi")).click());
await p.waitForFunction(() => document.body.innerText.includes("Đã vào phòng")); await sleep(1300);
// 1) tải lại ở phòng chờ
await host.reload(); await sleep(1500);
let t = await text(host); console.log("1) reload ở phòng chờ:", t.slice(0, 90));
if (!t.includes(pin) || !t.includes("Lan")) problems.push("tải lại ở phòng chờ mất phòng hoặc mất danh sách");
// 2) bắt đầu, tải lại giữa câu hỏi
await host.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.startsWith("Bắt đầu")).click()); await sleep(600);
await host.reload(); await sleep(1500);
t = await text(host); console.log("2) reload giữa câu:", t.slice(0, 100));
if (!/Câu 1\/5/.test(t) || !/Đã trả lời 0\/1/.test(t)) problems.push("tải lại giữa câu hỏi mất trạng thái");
// 3) học sinh trả lời -> kết quả; tải lại ở màn kết quả vẫn bấm được Câu tiếp
await p.evaluate(() => document.querySelector("button.opt").click()); await sleep(300);
await p.evaluate(() => { const g = [...document.querySelectorAll("button")].find((x) => /^Gửi/.test(x.textContent.trim()) && !x.disabled); if (g) g.click(); }); await sleep(800); // câu nhiều đáp án cần bấm Gửi
await host.reload(); await sleep(1500);
t = await text(host); console.log("3) reload ở màn kết quả:", t.slice(0, 120));
if (!t.includes("Câu tiếp")) problems.push("không có nút Câu tiếp sau khi tải lại ở màn kết quả");
await host.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.startsWith("Câu tiếp")).click()); await sleep(600);
t = await text(host); if (!/Câu 2\/5/.test(t)) problems.push("không sang được câu 2 sau khi tải lại");
// 4) kết thúc rồi "Tạo phòng mới" quay về màn tạo phòng
host.on("dialog", (d) => d.accept());
await host.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.startsWith("Kết thúc") && !x.textContent.includes("câu")).click()); await sleep(700);
await host.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.startsWith("Tạo phòng mới")).click()); await sleep(400);
t = await text(host); console.log("4) sau 'Tạo phòng mới':", t.slice(0, 40));
if (!t.includes("Chọn đề")) problems.push("Tạo phòng mới không quay về màn tạo phòng");
await host.reload(); await sleep(600);
if (!(await text(host)).includes("Chọn đề")) problems.push("sau khi rời phòng, tải lại vẫn vào phòng cũ");
// 5) PIN cũ không còn tồn tại -> tự quay về màn tạo phòng
await host.evaluate(() => localStorage.setItem("quiz:hostPin", "000000")); await host.reload(); await sleep(6000);
t = await text(host); console.log("5) PIN không tồn tại:", t.slice(0, 40));
if (!t.includes("Chọn đề")) problems.push("PIN cũ không tồn tại nhưng không quay về màn tạo phòng");
console.log("Vấn đề:", problems.length ? problems : "không có");
await b.close(); process.exit(0);

import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { useSample, fillJoin } from "../lib/h.mjs";
const OUT = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await launchBrowser();
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const mk = async (w, h, iso) => { const p = iso ? await (await browser.createBrowserContext()).newPage() : await browser.newPage(); await p.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: w < 600, hasTouch: w < 600 }); p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text())); return p; };
const clickText = (p, t) => p.evaluate((t) => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith(t) && !x.disabled); if (b) b.click(); return !!b; }, t);
const txt = (p) => p.evaluate(() => document.body.innerText);

const host = await mk(1280, 800);
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload();
await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
await host.evaluate(() => document.querySelector(".tnav button").click()); await sleep(400);
await useSample(host); await sleep(200);
for (let k = 0; k < 3; k++) { await host.evaluate((k) => document.querySelectorAll(".checks input[type=checkbox]")[k].click(), k); await sleep(100); } // tắt đảo để A = đáp án gốc
await clickText(host, "Tạo phòng với");
await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin = (await txt(host)).match(/PIN[\s\n]*(\d{6})/)[1];

const s = await mk(390, 844, true);
await s.evaluateOnNewDocument(() => { window.__buzz = []; navigator.vibrate = (p) => { window.__buzz.push(p); return true; }; });
await s.goto(`${BASE}/p/${pin}`); await s.waitForSelector("#j-name");
await s.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent.includes("Vào chơi")), { timeout: 8000 });
check(/Nhập họ tên thật và mã sinh viên/.test(await txt(s)) && !!(await s.$(".brand.big")), "trang vào phòng thiếu logo/hướng dẫn");
await fillJoin(s, "Minh");
check(/4\/20/.test(await txt(s)), "thiếu bộ đếm ký tự biệt danh");
await s.screenshot({ path: `${OUT}/80-join.png` });
await clickText(s, "Vào chơi"); await s.waitForFunction(() => document.body.innerText.includes("Đã vào phòng"), { timeout: 8000 });
await sleep(2600);
await clickText(host, "Bắt đầu"); await s.waitForFunction(() => document.body.innerText.includes("Câu 1/5"), { timeout: 8000 });
// đồng hồ: ban đầu trung tính
check(await s.$eval(".timer", (e) => !e.classList.contains("warn") && !e.classList.contains("urgent")), "đồng hồ phải trung tính lúc đầu");
const dimN = await s.evaluate(async () => { let max = 0; const mo = new MutationObserver(() => { max = Math.max(max, document.querySelectorAll("button.opt.dim").length); }); mo.observe(document.body, { subtree: true, attributes: true, childList: true }); document.querySelectorAll("button.opt")[0].click(); await new Promise((r) => setTimeout(r, 800)); mo.disconnect(); return max; });
check(dimN >= 2, "sau khi chọn phải mờ các đáp án còn lại, thấy " + dimN);
check((await s.evaluate(() => window.__buzz)).length >= 1, "không rung khi chọn đáp án");
await s.waitForFunction(() => /Đúng!|Chưa đúng/.test(document.body.innerText), { timeout: 8000 });
await sleep(1000);
check(/\+1\d\d/.test(await txt(s)), "điểm cộng chưa chạy xong về giá trị cuối: " + (await txt(s)).slice(0, 120));
const b1 = await s.evaluate(() => window.__buzz); check(b1.some((x) => Array.isArray(x)), "không rung khi có kết quả đúng");
await s.screenshot({ path: `${OUT}/81-result.png` });
const lb = await host.evaluate(() => [...document.querySelectorAll(".lb .line")].map((e) => e.innerText.replace(/\s+/g, " ")));
check(lb.length >= 1 && /🥇/.test(lb[0]), "bảng xếp hạng thiếu huy chương: " + lb);
await host.screenshot({ path: `${OUT}/82-lb.png` });
// câu 2: đúng tiếp => chuỗi 2
await sleep(700); await clickText(host, "Câu tiếp"); await s.waitForFunction(() => document.body.innerText.includes("Câu 2/5"), { timeout: 8000 });
await s.evaluate(() => document.querySelectorAll("button.opt")[0].click());
await s.waitForFunction(() => /Đúng!|Chưa đúng/.test(document.body.innerText), { timeout: 8000 }); await sleep(900);
check(/Chuỗi 2 câu đúng liên tiếp/.test(await txt(s)), "thiếu nhãn chuỗi đúng: " + (await txt(s)).slice(0, 200));
await s.screenshot({ path: `${OUT}/83-streak.png` });
// các câu sau: tìm câu có giới hạn thời gian (câu ∞ thì bỏ qua), để đồng hồ chạy tới 5 giây cuối
let tested = false;
for (let q = 3; q <= 5 && !tested; q++) {
  await sleep(500); await clickText(host, "Câu tiếp"); await s.waitForFunction((q) => document.body.innerText.includes(`Câu ${q}/5`), { timeout: 8000 }, q);
  const lim = await s.$eval(".timer", (e) => /^\d+$/.test(e.textContent.trim()));
  if (!lim) { await sleep(300); await s.evaluate(() => document.querySelectorAll("button.opt")[0]?.click()); await s.keyboard.press("Enter"); await clickText(host, "Kết thúc câu"); await host.waitForFunction(() => document.body.innerText.includes("Top 5"), { timeout: 8000 }).catch(() => {}); continue; }
  tested = true;
  await s.waitForFunction(() => document.querySelector(".timer.warn"), { timeout: 22000 }).catch(() => check(false, "đồng hồ không chuyển sang màu cảnh báo"));
  await s.waitForFunction(() => document.querySelector(".timer.urgent"), { timeout: 22000 }).catch(() => check(false, "đồng hồ không chuyển sang đỏ ở 5 giây cuối"));
}
check(tested, "không có câu nào giới hạn thời gian để thử đồng hồ");
await s.screenshot({ path: `${OUT}/84-urgent.png` });
if (errs.length) console.log("Lỗi console:", errs.slice(0, 4)); else console.log("Lỗi console: không có");
await browser.close();
if (problems.length) { console.log("Vấn đề:\n- " + problems.join("\n- ")); process.exit(1); } else console.log("Vấn đề: không có");

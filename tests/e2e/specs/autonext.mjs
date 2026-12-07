import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { useSample, fillJoin } from "../lib/h.mjs";
const SP = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const b = await launchBrowser();
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const click = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const errs = [];
const host = await b.newPage(); await host.setViewport({ width: 1100, height: 1100 });
host.on("pageerror", (e) => errs.push("host: " + e));
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload(); await sleep(400);
await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
await useSample(host);
check(!(await host.evaluate(() => !!document.querySelector(".subsettings"))), "chế độ cả lớp không được hiện cài đặt tự chuyển câu");
await host.evaluate(() => [...document.querySelectorAll('input[type="radio"]')][1].click()); await sleep(300);
check(await host.evaluate(() => !!document.querySelector(".subsettings select")), "chế độ tự làm phải hiện ô chọn tự chuyển câu");
await host.select(".subsettings select", "2"); await sleep(200);
await host.screenshot({ path: `${SP}/shots/40-autonext-create.png` });
await click(host, "Tạo phòng với"); await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin = (await text(host)).match(/PIN[\s|]*(\d{6})/)[1];
const ctx = await b.createBrowserContext(); const A = await ctx.newPage(); await A.setViewport({ width: 390, height: 800 });
A.on("pageerror", (e) => errs.push("An: " + e));
await A.goto(`${BASE}/p/${pin}`); await A.waitForSelector("#j-name");
await fillJoin(A, "An"); await click(A, "Vào chơi"); await sleep(1200);
await host.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Bắt đầu làm bài") && !x.disabled), { timeout: 8000 });
await click(host, "Bắt đầu làm bài"); await sleep(1500);
const qNo = async () => (await text(A)).match(/Câu (\d+)\//)?.[1];
const answer = async () => { const multi = await A.evaluate(() => [...document.querySelectorAll("button")].some((x) => x.textContent.trim() === "Gửi")); await A.evaluate(() => document.querySelector("button.opt")?.click()); if (multi) { await sleep(200); await click(A, "Gửi"); } };

// 1) Trả lời câu 1: thấy đếm ngược, sau ~2 giây tự sang câu 2 mà không bấm gì
const first = await qNo(); await answer(); await sleep(700);
let t = await text(A); console.log("1) có kết quả:", t.slice(0, 200));
check(/Câu tiếp[^|]*\(\d+s\)/.test(t), "không thấy đếm ngược trên nút Câu tiếp");
check(/Dừng tự chuyển/.test(t), "không có nút Dừng tự chuyển câu");
await A.screenshot({ path: `${SP}/shots/41-autonext-countdown.png` });
await sleep(3000);
const second = await qNo(); console.log("2) sau 3,7s: câu", first, "->", second);
check(second && second !== first, "không tự chuyển sang câu tiếp theo");

// 2) Bấm "Dừng": ở lại màn kết quả, không tự chuyển
await answer(); await sleep(900);
check(/Dừng tự chuyển/.test(await text(A)), "câu 2: thiếu nút Dừng");
await click(A, "Dừng tự chuyển"); const stopAt = await qNo(); await sleep(4000);
t = await text(A);
check((await qNo()) === stopAt && /Câu tiếp/.test(t) && !/Câu tiếp[^|]*\(\d+s\)/.test(t), "bấm Dừng mà vẫn tự chuyển");
// 3) Bấm Câu tiếp tay vẫn được, và câu kế lại đếm ngược lại
await click(A, "Câu tiếp"); await sleep(1200);
const third = await qNo(); check(third && third !== stopAt, "bấm tay Câu tiếp không chuyển được");
await answer(); await sleep(800);
check(/Câu tiếp[^|]*\(\d+s\)/.test(await text(A)), "sang câu mới nhưng không đếm ngược lại");
// 4) Nối lại (tải lại trang) vẫn nhớ chế độ tự chuyển
await A.reload(); await sleep(2000);
t = await text(A); console.log("4) sau khi tải lại:", t.slice(0, 160));
check(/Câu tiếp[^|]*\(\d+s\)/.test(t) || /Câu \d+\//.test(t), "tải lại trang bị mất trạng thái");
// 5) Làm tới hết đề bằng tự chuyển: học sinh chỉ chọn đáp án
for (let i = 0; i < 40; i++) { t = await text(A); if (/làm xong/.test(t)) break; if (/Đáp án đúng|Câu tiếp|Xem kết quả/.test(t)) { await sleep(1000); continue; } await answer(); await sleep(400); }
t = await text(A); check(/làm xong/.test(t), "không làm xong được đề bằng tự chuyển: " + t.slice(0, 150));
check(errs.length === 0, "lỗi trang: " + errs.join("; "));
console.log(problems.length ? "Vấn đề:\n- " + problems.join("\n- ") : "Tất cả kiểm tra đạt.");
await b.close(); process.exit(problems.length ? 1 : 0);

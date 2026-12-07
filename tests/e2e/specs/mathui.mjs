import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { goEditor, fillJoin } from "../lib/h.mjs";
const SP = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const b = await launchBrowser();
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const click = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const errs = []; const reqs = [];
const host = await b.newPage(); await host.setViewport({ width: 1100, height: 1000 });
host.on("pageerror", (e) => errs.push("host: " + e)); host.on("console", (m) => { if (m.type() === "error") errs.push("hostconsole: " + m.text()); });
host.on("request", (r) => reqs.push(r.url()));
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload(); await sleep(400);
await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
// 1) đề chỉ có chữ: không được tải thư viện công thức
await goEditor(host); await click(host, "Dùng đề mẫu"); await sleep(1200);
await host.evaluate(() => document.querySelector("details.fold summary")?.click()); await sleep(600);
check(!reqs.some((u) => /katex|\.woff2/i.test(u)), "đề chữ thường mà vẫn tải thư viện công thức: " + reqs.filter((u) => /katex|woff/i.test(u)).join(","));
// 2) đề mẫu có công thức: xem trước vẽ công thức
await click(host, "Đề mẫu có công thức"); await sleep(1500);
await host.evaluate(() => document.querySelector("details.fold summary")?.click()); await sleep(1200);
const nk = await host.evaluate(() => document.querySelectorAll(".preview .katex").length);
console.log("xem trước: số công thức đã vẽ =", nk);
check(nk >= 20, "xem trước chưa vẽ công thức (" + nk + ")");
check(!(await host.evaluate(() => document.querySelector(".preview").innerText.includes("\\frac"))), "xem trước còn hiện mã \\frac");
await host.evaluate(() => document.querySelector(".preview").scrollIntoView()); await sleep(300);
await host.screenshot({ path: `${SP}/shots/50-math-preview.png` });
// 3) tạo phòng cả lớp, học sinh vào, câu 1
await click(host, "Chỉ tạo phòng"); await sleep(600);
for (const [i, v] of [[0, false], [1, false], [2, false]]) { /* tắt đảo để câu 1 là phân số */ await host.evaluate((i) => document.querySelectorAll(".checks input[type=checkbox]")[i].click(), i); await sleep(150); }
await click(host, "Tạo phòng với"); await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin = (await text(host)).match(/PIN[\s|]*(\d{6})/)[1];
const ctx = await b.createBrowserContext(); const A = await ctx.newPage(); await A.setViewport({ width: 390, height: 800 });
A.on("pageerror", (e) => errs.push("An: " + e)); A.on("console", (m) => { if (m.type() === "error") errs.push("Anconsole: " + m.text()); });
await A.goto(`${BASE}/p/${pin}`); await A.waitForSelector("#j-name");
await fillJoin(A, "An"); await click(A, "Vào chơi"); await sleep(1200);
await host.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Bắt đầu") && !x.disabled), { timeout: 8000 });
await click(host, "Bắt đầu"); await sleep(2500);
const kA = await A.evaluate(() => ({ prompt: document.querySelectorAll(".prompt .katex").length, opts: document.querySelectorAll("button.opt .katex").length, raw: document.body.innerText.includes("\\frac") || document.body.innerText.includes("$") }));
console.log("học sinh câu 1:", JSON.stringify(kA));
check(kA.prompt >= 1 && kA.opts >= 4 && !kA.raw, "học sinh không thấy công thức đã vẽ: " + JSON.stringify(kA));
await A.screenshot({ path: `${SP}/shots/51-math-student.png` });
const kH = await host.evaluate(() => document.querySelectorAll(".katex").length);
check(kH >= 2, "giảng viên không thấy công thức ở câu hỏi: " + kH);
await host.screenshot({ path: `${SP}/shots/52-math-host.png` });
// chọn đáp án B (đúng) và xem giải thích có công thức
await A.evaluate(() => document.querySelectorAll("button.opt")[1].click()); await sleep(800);
await click(host, "Kết thúc câu").catch?.(() => {}); await sleep(1500);
const ex = await A.evaluate(() => ({ kat: document.querySelectorAll(".katex").length, txt: document.body.innerText.slice(0, 200) }));
console.log("học sinh sau khi trả lời:", ex.kat, ex.txt.replace(/\n+/g, " | ").slice(0, 120));
await A.screenshot({ path: `${SP}/shots/53-math-reveal.png` });
check(errs.length === 0, "lỗi: " + errs.join("; ").slice(0, 500));
console.log(problems.length ? "Vấn đề:\n- " + problems.join("\n- ") : "Tất cả kiểm tra đạt.");
await b.close(); process.exit(problems.length ? 1 : 0);

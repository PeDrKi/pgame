import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { goEditor, useSample } from "../lib/h.mjs";
import fs from "node:fs";
const SP = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const p = await b.newPage(); await p.setViewport({ width: 1100, height: 1300 });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
const client = await p.createCDPSession();
fs.rmSync(`${SP}/dl/x`, { recursive: true, force: true }); fs.mkdirSync(`${SP}/dl/x`, { recursive: true });
await client.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: `${SP}/dl/x`, eventsEnabled: false });
const status = () => p.$eval('[data-testid="import-status"]', (e) => e.innerText.replace(/\n+/g, " | "));
const alertTxt = () => p.evaluate(() => [...document.querySelectorAll('[role="alert"]')].map((e) => e.innerText).join(" | "));
const problems = [];
await p.goto(`${BASE}/host`); await sleep(400);
await p.waitForSelector('input[type="password"]'); await p.type('input[type="password"]', "dev-secret"); await p.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 1500));
await goEditor(p);
const input = await p.$('input[type="file"]');

// 1) Tải mẫu .xlsx rồi mở lại đúng file đó
await p.evaluate(() => [...document.querySelectorAll("a")].find((x) => x.textContent.includes("Mẫu Excel")).click());
await sleep(1000);
console.log("1) tải về:", fs.readdirSync(`${SP}/dl/x`));
await input.uploadFile(`${SP}/dl/x/mau-de-thi.xlsx`); await sleep(1200);
const s1 = await status(); console.log("   mở lại mẫu .xlsx:", s1);
if (!s1.includes("5 câu")) problems.push("mẫu .xlsx không ra 5 câu");
const ta = await p.$eval("textarea", (t) => t.value);
if (!ta.includes("Thủ đô của Việt Nam") || !ta.includes("không giới hạn")) problems.push("nội dung mẫu .xlsx bị sai");
if (!/\n[^\n]*\t[^\n]*\t/.test(ta)) problems.push("không chuyển sang dạng bảng tab");

// 2) File có số, tiêu đề tiếng Việt, dòng trống, 2 lỗi, sheet thứ hai
await input.uploadFile(`${SP}/dl/thu.xlsx`); await sleep(1200);
const s2 = await status(); console.log("2) thu.xlsx:", s2);
if (!/Dòng 3: .*2 đến 4/.test(s2) || !/Dòng 5: .*tối thiểu là 10/.test(s2) || !s2.includes("2/4")) problems.push("lỗi file thu.xlsx không đúng như mong đợi");

// 3) File hỏng và .xls
await input.uploadFile(`${SP}/dl/hong.xlsx`); await sleep(1200);
const a3 = await alertTxt(); console.log("3) file hỏng:", a3);
if (!a3.includes("Không đọc được file")) problems.push("file hỏng không báo lỗi");
await input.uploadFile(`${SP}/dl/cu.xls`); await sleep(500);
const a4 = await alertTxt(); console.log("   file .xls:", a4);
if (!a4.includes(".xls")) problems.push(".xls không báo lỗi rõ ràng");

// 4) Mở lại mẫu, tạo phòng
await input.uploadFile(`${SP}/dl/x/mau-de-thi.xlsx`); await sleep(1200);
await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Chỉ tạo phòng")).click()); await sleep(600);
await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Tạo phòng với")).click());
await p.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
console.log("4) tạo phòng từ .xlsx:", (await p.evaluate(() => document.body.innerText)).match(/PIN[\s|]*\d{6}/)[0]);
console.log("Lỗi console:", errs.length ? errs : "không có");
console.log("Vấn đề:", problems.length ? problems : "không có");
await b.close(); process.exit(0);

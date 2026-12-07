import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { goEditor, useSample } from "../lib/h.mjs";
import fs from "node:fs";
const SP = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const p = await b.newPage(); await p.setViewport({ width: 1100, height: 1300 });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
const client = await p.createCDPSession();
await client.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: `${SP}/dl/out`, eventsEnabled: false });
fs.mkdirSync(`${SP}/dl/out`, { recursive: true });
const status = () => p.$eval('[data-testid="import-status"]', (e) => e.innerText.replace(/\n+/g, " | "));
const createBtn = () => p.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Chỉ tạo phòng")); return { text: b.textContent, disabled: b.disabled }; });
const problems = [];
await p.goto(`${BASE}/host`); await sleep(500);
await p.waitForSelector('input[type="password"]'); await p.type('input[type="password"]', "dev-secret"); await p.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 1500));
await goEditor(p);
await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Dùng đề mẫu")).click());
console.log("1) đề mẫu :", await status());

// 2) Tải file mẫu và kiểm tra BOM + đọc lại chính file đó
await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Mẫu CSV")).click());
await sleep(1000);
const files = fs.readdirSync(`${SP}/dl/out`); console.log("2) file tải về:", files);
const buf = fs.readFileSync(`${SP}/dl/out/mau-de-thi.csv`);
if (!(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf)) problems.push("file mẫu thiếu BOM UTF-8");
if (!buf.toString("utf8").includes("Thủ đô")) problems.push("file mẫu sai tiếng Việt");
const input = await p.$('input[type="file"]');
await input.uploadFile(`${SP}/dl/out/mau-de-thi.csv`); await sleep(400);
const s2 = await status(); console.log("   mở lại file mẫu:", s2);
if (!s2.includes("5 câu")) problems.push("mở lại file mẫu không ra 5 câu");

// 3) File lỗi (dấu ; + BOM): phải báo từng dòng và khóa nút tạo phòng
await input.uploadFile(`${SP}/dl/loi.csv`); await sleep(400);
const s3 = await status(); console.log("3) file lỗi :", s3);
if (!/Dòng 3/.test(s3) || !/Dòng 4/.test(s3)) problems.push("không báo đủ các dòng lỗi");
const c3 = await createBtn(); console.log("   nút:", c3);
if (!c3.disabled) problems.push("nút tạo phòng không bị khóa khi có lỗi");
await p.screenshot({ path: `${SP}/shots/11-import-errors.png` });

// 4) Sửa lỗi (dán lại bản đúng, dạng tab như copy từ Excel) rồi tạo phòng
await p.$eval("textarea", (t) => { t.focus(); });
await p.evaluate(() => { const t = document.querySelector("textarea"); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set; set.call(t, "Đề bài\tA\tB\tC\tĐáp án đúng\tThời gian\nHai cộng hai?\t3\t4\t5\tb\t10\nThủ đô Pháp?\tParis\tRome\t\ta\tkhông giới hạn"); t.dispatchEvent(new Event("input", { bubbles: true })); });
await sleep(400);
const s4 = await status(); console.log("4) dán từ bảng tính:", s4);
const c4 = await createBtn(); console.log("   nút:", c4);
if (c4.disabled || !s4.includes("2 câu")) problems.push("dán từ bảng tính không tạo được");
await p.screenshot({ path: `${SP}/shots/12-import-ok.png` });
await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Chỉ tạo phòng")).click()); await sleep(600);
await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Tạo phòng với")).click());
await p.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
console.log("   tạo phòng:", (await p.evaluate(() => document.body.innerText)).match(/PIN[\s|]*\d{6}/)[0]);
console.log("Lỗi console:", errs.length ? errs : "không có");
console.log("Vấn đề:", problems.length ? problems : "không có");
await b.close(); process.exit(0);

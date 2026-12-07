import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import fs from "node:fs";
const SP = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const p = await b.newPage(); await p.setViewport({ width: 1100, height: 1000 });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const text = () => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const clickIn = (sel, t) => p.evaluate((sel, t) => { const x = [...document.querySelectorAll(sel)].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, sel, t);
const dropFiles = (files) => p.evaluate((files) => {
  const dt = new DataTransfer();
  for (const f of files) { const bin = Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0)); dt.items.add(new File([bin], f.name)); }
  const z = document.querySelector(".dropzone");
  for (const t of ["dragenter", "dragover", "drop"]) z.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
}, files.map(([name, path]) => ({ name, b64: fs.readFileSync(path).toString("base64") })));
p.on("dialog", async (d) => { if (d.type() === "prompt") await d.accept(globalThis.promptAnswer ?? ""); else await d.accept(); });

await p.goto(`${BASE}/host`); await p.evaluate(() => localStorage.clear()); await p.reload(); await sleep(400);
await p.type('input[type="password"]', "dev-secret"); await p.keyboard.press("Enter"); await sleep(1500);
await clickIn(".tnav button", "Kho bộ đề"); await sleep(800);

// 1) kéo thả 1 file xlsx -> mở soạn đề, tên đề từ tên file
await dropFiles([["de-mau-15-cau.xlsx", `${SP}/sample/de-mau-15-cau.xlsx`]]); await sleep(1200);
let t = await text(); console.log("1) thả 1 file:", t.slice(t.indexOf("Sửa đề") >= 0 ? t.indexOf("Sửa đề") : t.indexOf("Soạn đề mới"), 300));
check(/15 câu hợp lệ/.test(t), "thả file xlsx không đọc được 15 câu");
const title = await p.$eval('input[type="text"]', (e) => e.value); check(title === "de mau 15 cau", "tên đề không lấy từ tên file: " + title);
await p.screenshot({ path: `${SP}/shots/50-editor-drop.png` });
// đặt danh mục Toán rồi lưu
const cat = await p.$$('input[type="text"]'); await cat[1].type("Toán");
await clickIn("button", "Lưu vào kho"); await sleep(1000);
check(/Đã lưu vào kho/.test(await text()), "không lưu được đề với danh mục");
await p.click(".phead .btn.ghost"); await sleep(900);

// 2) kéo thả nhiều file: 1 hợp lệ (csv), 1 lỗi
await dropFiles([["tieng-anh-lop-5.csv", `${SP}/sample/de-mau-15-cau.csv`], ["loi.csv", `${SP}/dl/loi.csv`]]); await sleep(2000);
t = await text(); console.log("2) thả 2 file:", t.slice(t.indexOf("Kết quả nhập"), t.indexOf("Kết quả nhập") + 200));
check(/✓ tieng-anh-lop-5.csv/.test(t) && /✗ loi.csv/.test(t), "kết quả nhập nhiều file sai");

// 3) chuyển đề 'tieng anh lop 5' sang danh mục mới 'Tiếng Anh'
globalThis.promptAnswer = "Tiếng Anh";
await p.evaluate(() => { const rows = [...document.querySelectorAll(".qitem")]; const r = rows.find((x) => x.textContent.includes("tieng anh lop 5")); const s = r.querySelector("select"); s.value = "\u0001new"; s.dispatchEvent(new Event("change", { bubbles: true })); });
await sleep(1200);
t = await text(); console.log("3) sau khi chuyển:", t.slice(t.indexOf("Danh mục") > 0 ? 0 : 0, 0), (await p.$$eval(".catchip", (a) => a.map((x) => x.innerText.replace(/\n/g, " ")))).join(" | "));
const chips = await p.$$eval(".catchip", (a) => a.map((x) => x.innerText.replace(/\s+/g, " ")));
check(chips.some((c) => c.startsWith("Toán")) && chips.some((c) => c.startsWith("Tiếng Anh")), "thiếu chip danh mục: " + chips);
const gt = await p.$$eval(".group-title", (a) => a.map((x) => x.innerText));
check(gt.length >= 2 && gt.some((x) => /toán/i.test(x)) && gt.some((x) => /tiếng anh/i.test(x)), "chế độ Tất cả không gom nhóm: " + gt);
await p.screenshot({ path: `${SP}/shots/51-library-cats.png` });

// 4) lọc theo danh mục, đổi tên, bỏ danh mục
await clickIn(".catchip", "Tiếng Anh"); await sleep(300);
let items = await p.$$eval(".qitem-title", (a) => a.map((x) => x.innerText)); check(items.length === 1 && items[0] === "tieng anh lop 5", "lọc theo danh mục sai: " + items);
globalThis.promptAnswer = "English";
await clickIn("button", "Đổi tên"); await sleep(1200);
const chips2 = await p.$$eval(".catchip", (a) => a.map((x) => x.innerText.replace(/\s+/g, " ")));
console.log("4) sau đổi tên:", chips2);
check(chips2.some((c) => c.startsWith("English")) && !chips2.some((c) => c.startsWith("Tiếng Anh")), "đổi tên danh mục không có tác dụng");
await clickIn("button", "Bỏ danh mục"); await sleep(1200);
const chips3 = await p.$$eval(".catchip", (a) => a.map((x) => x.innerText.replace(/\s+/g, " "))); console.log("   sau bỏ danh mục:", chips3);
check(chips3.some((c) => c.startsWith("Chưa phân loại")) && !chips3.some((c) => c.startsWith("English")), "bỏ danh mục sai");

// 5) tab Tạo phòng: chip + nhóm; chọn đề rồi tạo phòng
await clickIn(".tnav button", "Tạo phòng"); await sleep(1000);
check((await p.$$eval(".catchip", (a) => a.length)) >= 3, "tab Tạo phòng thiếu chip danh mục");
await p.screenshot({ path: `${SP}/shots/52-create-cats.png` });
await clickIn(".pick", "de mau 15 cau"); await sleep(900);
t = await text(); check(/Tạo phòng với 15 câu/.test(t), "chọn đề ở tab Tạo phòng không ra 15 câu");
// sửa đề: danh mục được nạp lại
await clickIn(".tnav button", "Kho bộ đề"); await sleep(700);
await p.evaluate(() => { const r = [...document.querySelectorAll(".qitem")].find((x) => x.textContent.includes("de mau 15 cau")); [...r.querySelectorAll("button")].find((x) => x.textContent.includes("Sửa")).click(); }); await sleep(900);
const cv = await p.$$eval('input[type="text"]', (a) => a.map((x) => x.value)); console.log("5) sửa đề:", cv);
check(cv[1] === "Toán", "mở đề sửa không nạp danh mục");
console.log("Lỗi console:", errs.length ? errs : "không có");
console.log("Vấn đề:", problems.length ? problems : "không có");
await b.close(); process.exit(0);

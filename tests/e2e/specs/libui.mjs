import { BASE, D1, launchBrowser } from "../lib/env.mjs";
const SP = process.argv[2];
const HTTP = `${BASE}`, K = "dev-secret";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = (path, m = "GET", body) => fetch(HTTP + path, { method: m, headers: { authorization: `Bearer ${K}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json());
const O = [{ id: "a", text: "x" }, { id: "b", text: "y" }];
const Q = (prompt) => ({ prompt, options: O, correct: ["a"], timeLimitSec: 10 });
// dọn kho
for (const r of (await api("/api/quizzes")).quizzes) { await api(`/api/quizzes/${r.id}`, "DELETE"); await api(`/api/quizzes/${r.id}?purge=1`, "DELETE"); }
await api("/api/trash/empty", "POST", {});
await api("/api/quizzes", "POST", { title: "Ôn tập Đạo hàm", category: "Toán", tags: ["Giữa kỳ", "Lớp 12"], questions: [Q("Đạo hàm của sin x là gì?"), Q("Tích phân từ 0 đến 1")] });
await api("/api/quizzes", "POST", { title: "Unit 3 Grammar", category: "Anh", tags: ["Giữa kỳ"], questions: [Q("She ___ to school every day")] });
await api("/api/quizzes", "POST", { title: "Hàm số bậc hai", category: "Toán", tags: ["Cuối kỳ"], questions: [Q("Parabol có đỉnh ở đâu?"), Q("Delta"), Q("Vi-et")] });
await api("/api/quizzes", "POST", { title: "Không thẻ", questions: [Q("Câu hỏi về quang hợp")] });

const b = await launchBrowser();
const p = await b.newPage(); await p.setViewport({ width: 1100, height: 1100 });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
const problems = []; const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
p.on("dialog", async (d) => { await d.accept(); });
const clickIn = (sel, t, root = "document") => p.evaluate((sel, t) => { const x = [...document.querySelectorAll(sel)].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, sel, t);
const titles = () => p.$$eval(".qitem-title", (a) => a.map((x) => x.innerText));
const text = () => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const clearSearch = async () => { await p.focus('input[type="search"]'); await p.keyboard.down("Control"); await p.keyboard.press("a"); await p.keyboard.up("Control"); await p.keyboard.press("Backspace"); };
const itemBtn = (title, label) => p.evaluate((title, label) => { const r = [...document.querySelectorAll(".qitem")].find((x) => x.querySelector(".qitem-title").textContent === title); const x = [...r.querySelectorAll("button")].find((x) => (x.textContent.trim() === label || x.getAttribute("aria-label")?.startsWith(label))); if (x) x.click(); return !!x; }, title, label);
const menu = async (title, label) => { await itemBtn(title, "Thêm thao tác"); await sleep(150); const ok = await p.evaluate((label) => { const x = [...document.querySelectorAll(".more-menu button")].find((x) => x.textContent.includes(label)); if (x) x.click(); return !!x; }, label); await sleep(900); return ok; };

await p.goto(HTTP + "/host"); await p.evaluate(() => localStorage.clear()); await p.reload(); await sleep(400);
// bắt file tải về
await p.evaluateOnNewDocument(() => { window.__dl = []; const o = URL.createObjectURL; URL.createObjectURL = (b) => { b.arrayBuffer().then((ab) => { const u = new Uint8Array(ab); window.__dl.push({ type: b.type, bom: u[0] === 0xef && u[1] === 0xbb && u[2] === 0xbf, text: new TextDecoder().decode(u) }); }); return o.call(URL, b); }; });
await p.reload(); await sleep(400);
await p.type('input[type="password"]', K); await p.keyboard.press("Enter"); await sleep(1500);
await clickIn(".tnav button", "Kho bộ đề"); await sleep(1500);

// 1) thanh thẻ & lọc theo thẻ
let tags = await p.$$eval(".tagbar button, .tagbar .chip", (a) => a.map((x) => x.innerText.replace(/\s+/g, " ")));
console.log("1) thanh thẻ:", tags);
check(tags.some((t) => /Giữa kỳ.*2/.test(t)) && tags.some((t) => /Cuối kỳ/.test(t)), "thanh thẻ thiếu thẻ/đếm sai: " + tags);
await p.evaluate(() => { const x = [...document.querySelectorAll(".tagbar button")].find((x) => x.textContent.includes("Giữa kỳ")); x.click(); }); await sleep(300);
let t = await titles(); check(t.length === 2 && t.includes("Ôn tập Đạo hàm") && t.includes("Unit 3 Grammar"), "lọc thẻ Giữa kỳ sai: " + t);
await p.screenshot({ path: `${SP}/shots/60-library-tags.png` });
// thêm lọc danh mục Toán -> chỉ còn 1
await clickIn(".catchip", "Toán"); await sleep(300);
t = await titles(); check(t.length === 1 && t[0] === "Ôn tập Đạo hàm", "thẻ + danh mục sai: " + t);
await clickIn(".catchip", "Tất cả"); await sleep(200);
await p.evaluate(() => { const x = [...document.querySelectorAll(".tagbar button")].find((x) => /Bỏ lọc|Xóa lọc|Tất cả/.test(x.textContent)); x?.click(); }); await sleep(300);
// bỏ chọn thẻ bằng cách bấm lại
if ((await titles()).length !== 4) { await p.evaluate(() => { const x = [...document.querySelectorAll(".tagbar button")].find((x) => x.textContent.includes("Giữa kỳ")); x.click(); }); await sleep(300); }
check((await titles()).length === 4, "bỏ lọc thẻ không về 4 đề: " + (await titles()));

// 2) tìm trong nội dung (không dấu)
await p.type('input[type="search"]', "tich phan"); await sleep(1200);
t = await titles(); check(t.length === 1 && t[0] === "Ôn tập Đạo hàm", "tìm 'tich phan' sai: " + t);
check(/khớp trong nội dung/.test(await text()), "thiếu nhãn khớp trong nội dung");
await p.screenshot({ path: `${SP}/shots/61-library-search.png` });
await clearSearch(); await p.type('input[type="search"]', "unit"); await sleep(1000);
t = await titles(); check(t.length === 1 && t[0] === "Unit 3 Grammar", "tìm theo tên sai: " + t);
await clearSearch(); await sleep(400);
check((await titles()).length === 4, "xóa từ khóa phải hiện đủ đề");

// 3) sắp xếp
await p.select('select[aria-label="Sắp xếp"]', "count"); await sleep(300);
t = await titles(); check(t.indexOf("Hàm số bậc hai") < t.indexOf("Ôn tập Đạo hàm"), "sắp xếp nhiều câu nhất sai: " + t);
await p.select('select[aria-label="Sắp xếp"]', "name"); await sleep(300);
t = await titles(); check(t.indexOf("Hàm số bậc hai") < t.indexOf("Ôn tập Đạo hàm"), "sắp xếp tên sai");
console.log("3) sắp xếp tên:", t, errs.slice(0,3), (await text()).slice(280,900));
await p.select('select[aria-label="Sắp xếp"]', "recent");

// 4) nhân bản + tải CSV
await menu("Unit 3 Grammar", "Nhân bản");
t = await titles(); check(t.includes("Unit 3 Grammar (bản sao)"), "nhân bản không tạo đề: " + t);
await menu("Unit 3 Grammar", "Tải về (CSV)");
const dl = await p.evaluate(() => window.__dl); console.log("4) tải về:", dl.length, dl[0]?.type, JSON.stringify(dl[0]?.text.slice(0, 40)));
check(dl.length === 1 && dl[0].bom && /She/.test(dl[0].text), "CSV tải về sai (thiếu BOM/nội dung)");

// 5) thùng rác + hoàn tác
await menu("Unit 3 Grammar (bản sao)", "Chuyển vào thùng rác");
t = await titles(); check(!t.includes("Unit 3 Grammar (bản sao)"), "đề chưa biến mất sau khi bỏ vào thùng rác");
check(/Đã chuyển.*thùng rác/.test(await text()), "thiếu thanh hoàn tác");
await clickIn(".undobar button", "Hoàn tác"); await sleep(900);
check((await titles()).includes("Unit 3 Grammar (bản sao)"), "Hoàn tác không đưa đề về");
await menu("Unit 3 Grammar (bản sao)", "Chuyển vào thùng rác");
await menu("Không thẻ", "Chuyển vào thùng rác");
check(/Thùng rác \(2\)/.test(await text()), "nút thùng rác phải ghi 2: " + (await text()).slice(0, 200));
await clickIn("button", "Thùng rác"); await sleep(600);
t = await titles(); check(t.length === 2, "thùng rác phải có 2 đề: " + t);
console.log("5) thùng rác:", t, (await text()).match(/còn \d+ ngày/)?.[0]);
await p.screenshot({ path: `${SP}/shots/62-library-trash.png` });
await itemBtn("Không thẻ", "Khôi phục"); await sleep(900);
t = await titles(); check(t.length === 1 && t[0] === "Unit 3 Grammar (bản sao)", "khôi phục sai: " + t);
await clickIn("button", "Xóa vĩnh viễn"); await sleep(900);
check(/Thùng rác trống/.test(await text()), "xóa vĩnh viễn không làm trống thùng rác");
await clickIn("button", "Về kho bộ đề"); await sleep(800);
check((await titles()).length === 4 && (await titles()).includes("Không thẻ"), "về kho: phải còn 4 đề: " + (await titles()));
// dọn sạch
await menu("Không thẻ", "Chuyển vào thùng rác"); await clickIn("button", "Thùng rác"); await sleep(500); await clickIn("button", "Dọn sạch"); await sleep(900);
check(!/Thùng rác \(/.test(await text()) && /Soạn đề mới/.test(await text()), "dọn sạch phải về danh sách và ẩn nút thùng rác");
await api("/api/quizzes", "POST", { title: "Không thẻ", questions: [Q("Câu hỏi về quang hợp")] }); await p.reload(); await sleep(600);
await p.type('input[type="password"]', K).catch(() => {}); await sleep(200);
await clickIn(".tnav button", "Kho bộ đề"); await sleep(1200);

// 6) sao lưu cả kho -> xóa hết -> khôi phục bằng kéo thả
await p.evaluate(() => { window.__dl = []; });
await clickIn("button", "Sao lưu cả kho"); await sleep(2000);
const bk = await p.evaluate(() => window.__dl);
let backup = null; try { backup = JSON.parse(bk[0].text); } catch { /* */ }
console.log("6) sao lưu:", bk.length, backup?.format, backup?.quizzes?.length, backup?.quizzes?.map((q) => q.title + "/" + q.tags.join("+")));
check(backup?.format === "pgame-kho-de" && backup.quizzes.length === 4 && backup.quizzes.find((q) => q.title === "Ôn tập Đạo hàm")?.tags.length === 2, "file sao lưu sai");
const fs = await import("node:fs"); fs.writeFileSync(`${SP}/dl/backup.json`, bk[0].text);
fs.writeFileSync(`${SP}/dl/notbackup.json`, JSON.stringify({ hello: 1 }));
const drop = (files) => p.evaluate((files) => { const dt = new DataTransfer(); for (const f of files) dt.items.add(new File([f.text], f.name)); const z = document.querySelector(".dropzone"); for (const t of ["dragenter", "dragover", "drop"]) z.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt })); }, files);
// thả lại khi chưa xóa: tất cả bị bỏ qua (trùng)
await drop([{ name: "backup.json", text: bk[0].text }]); await sleep(2500);
t = await text(); check(/đã khôi phục 0 đề, bỏ qua 4 đề đã có/.test(t), "thả lại backup khi chưa xóa phải bỏ qua cả 4: " + t.slice(t.indexOf("Kết quả"), t.indexOf("Kết quả") + 160));
await drop([{ name: "notbackup.json", text: JSON.stringify({ hello: 1 }) }]); await sleep(1200);
check(/Không phải file sao lưu/.test(await text()), "file json lạ phải bị từ chối");
// xóa hết hẳn rồi khôi phục
for (const r of (await api("/api/quizzes")).quizzes) { await api(`/api/quizzes/${r.id}`, "DELETE"); await api(`/api/quizzes/${r.id}?purge=1`, "DELETE"); }
await p.reload(); await sleep(500); await p.type('input[type="password"]', K).catch(() => {}); await clickIn(".tnav button", "Kho bộ đề"); await sleep(1200);
check(/Chưa có đề nào/.test(await text()), "kho phải trống trước khi khôi phục");
await drop([{ name: "backup.json", text: bk[0].text }]); await sleep(3000);
t = await titles(); console.log("   sau khôi phục:", t);
check(t.length === 4, "khôi phục phải ra 4 đề: " + t);
const back = (await api("/api/quizzes")).quizzes.find((r) => r.title === "Ôn tập Đạo hàm");
const bt = typeof back.tags === "string" ? JSON.parse(back.tags) : back.tags;
check(back && bt.length === 2 && back.category === "Toán" && back.question_count === 2, "đề khôi phục mất thẻ/danh mục: " + JSON.stringify(back));
await p.screenshot({ path: `${SP}/shots/63-library-restored.png` });

// 7) soạn đề mới với thẻ
await clickIn("button", "Soạn đề mới"); await sleep(700);
const inputs = await p.$$('input[type="text"]');
await inputs[0].type("Đề thử thẻ");
await p.type('input[aria-label="Thêm thẻ"]', "Chương 1,"); await sleep(150);
await p.type('input[aria-label="Thêm thẻ"]', "Dễ"); await p.keyboard.press("Enter"); await sleep(150);
await p.type('input[aria-label="Thêm thẻ"]', "chuong 1"); await p.keyboard.press("Enter"); await sleep(150);
const chipsE = await p.$$eval(".taginput .tagchip", (a) => a.map((x) => x.innerText.replace(/[×\s]+$/, "")));
check(chipsE.join("|") === "Chương 1|Dễ", "thẻ trong trình soạn sai (trùng không dấu phải bị loại): " + chipsE);
await p.keyboard.press("Backspace");
await p.type('input[aria-label="Thêm thẻ"]', "Khó"); await p.keyboard.press("Enter");
await p.screenshot({ path: `${SP}/shots/64-editor-tags.png` });
const ta = await p.$("textarea");
await ta.type("type,prompt,a,b,c,d,correct,time,points\nsingle,Thủ đô Việt Nam?,Hà Nội,Huế,Đà Nẵng,Cần Thơ,a,15,100\n"); await sleep(500);
await clickIn("button", "Lưu vào kho"); await sleep(1200);
check(/Đã lưu vào kho/.test(await text()), "không lưu được đề có thẻ: " + (await text()).slice(0, 400));
await p.click(".phead .btn.ghost"); await sleep(1000);
const saved = (await api("/api/quizzes")).quizzes.find((r) => r.title === "Đề thử thẻ");
const st = saved && (typeof saved.tags === "string" ? JSON.parse(saved.tags) : saved.tags);
console.log("7) đề đã lưu thẻ:", st);
check(st && st.join("|") === "Chương 1|Khó", "thẻ lưu vào kho sai: " + JSON.stringify(st));
check((await p.$$eval(".qitem", (a) => a.find((x) => x.innerText.includes("Đề thử thẻ"))?.innerText ?? "")).includes("# Khó"), "chip thẻ không hiện trong danh sách");
// bấm vào thẻ trong thẻ đề => lọc
await p.evaluate(() => [...document.querySelectorAll(".qitem .tagchip")].find((x) => x.textContent.includes("Khó")).click()); await sleep(300);
t = await titles(); check(t.length === 1 && t[0] === "Đề thử thẻ", "bấm chip thẻ trên đề không lọc: " + t);
// mở lại để sửa: thẻ được nạp
await itemBtn("Đề thử thẻ", "Sửa"); await sleep(1000);
check((await p.$$eval(".taginput .tagchip", (a) => a.length)) === 2, "mở sửa đề không nạp thẻ");
await p.screenshot({ path: `${SP}/shots/65-editor-edit-tags.png` });

// 8) đề cũ chưa lập chỉ mục: tự lập chỉ mục khi mở kho rồi tìm được
if (errs.length) console.log("Lỗi console:", errs.slice(0, 5)); else console.log("Lỗi console: không có");
await b.close();
if (problems.length) { console.log("Vấn đề:\n- " + problems.join("\n- ")); process.exit(1); } else console.log("Vấn đề: không có");

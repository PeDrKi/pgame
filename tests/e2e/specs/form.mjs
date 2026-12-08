// Soạn đề bằng biểu mẫu: thêm/sửa/nhân bản/di chuyển/xóa câu, đồng bộ hai chiều với dạng Bảng/CSV, báo lỗi, lưu vào kho, điện thoại.
import { BASE, launchBrowser } from "../lib/env.mjs";
import { goEditor } from "../lib/h.mjs";
const OUT = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const txt = (p) => p.evaluate(() => document.body.innerText);
const clickBtn = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const clear = async (p, el) => { await el.focus(); await p.keyboard.down("Control"); await p.keyboard.press("KeyA"); await p.keyboard.up("Control"); await p.keyboard.press("Backspace"); };
const typeIn = async (p, sel, v) => { const el = await p.$(sel); if (!el) throw new Error("không thấy " + sel); await clear(p, el); if (v) await el.type(v); };
const table = async (p) => { await clickBtn(p, "Bảng / CSV"); await sleep(200); const v = await p.$eval('textarea[aria-label="Nội dung đề"]', (e) => e.value); return v; };
const status = async (p) => p.$eval('[data-testid="import-status"]', (e) => e.innerText);
// Cuộn phần tử ra giữa màn hình rồi mới bấm: thanh thao tác dính ở đáy có thể che nút nếu để puppeteer tự cuộn
const click = async (p, sel) => { await p.$eval(sel, (e) => e.scrollIntoView({ block: "center" })); await sleep(120); await p.click(sel); };
const cards = (p) => p.$$eval(".qcard", (a) => a.map((c) => ({ h: c.querySelector("h3").innerText, prompt: c.querySelector("textarea.qprompt").value })));

const p = await b.newPage(); await p.setViewport({ width: 1100, height: 1000 });
p.on("pageerror", (e) => errs.push(String(e))); p.on("dialog", (d) => d.accept());
await p.goto(`${BASE}/host`); await p.evaluate(() => localStorage.clear()); await p.reload();
await p.waitForSelector('input[type="password"]'); await p.type('input[type="password"]', "dev-secret"); await p.keyboard.press("Enter"); await sleep(1500);
await goEditor(p);

// 1) Chuyển sang biểu mẫu: đề trống => một thẻ trống, chưa báo lỗi
await clickBtn(p, "Biểu mẫu"); await sleep(300);
check((await cards(p)).length === 1, "đề trống phải có 1 thẻ trống");
check(await p.$eval('.seg button[aria-pressed="true"]', (e) => e.textContent) === "Biểu mẫu", "nút Biểu mẫu chưa ở trạng thái đang chọn (aria-pressed)");
check(!/chưa hợp lệ|cần sửa/.test(await txt(p)), "thẻ trống không được báo lỗi");

// 2) Câu 1: một đáp án đúng, có công thức
await typeIn(p, "textarea.qprompt", "Tính $x^2$ khi $x=3$?");
await p.waitForSelector(".mathprev .katex", { timeout: 8000 }).catch(() => {}); await sleep(400); // KaTeX nạp muộn làm dòng xem trước đổi chiều cao: chờ xong rồi mới bấm các ô bên dưới
check(!!(await p.$(".mathprev .katex")), "chưa có xem trước công thức");
await typeIn(p, 'input[aria-label="Phương án A, câu 1"]', "6");
await typeIn(p, 'input[aria-label="Phương án B, câu 1"]', "9, vì 3·3");
await typeIn(p, 'input[aria-label="Phương án C, câu 1"]', "12");
await click(p, 'input[aria-label="Phương án B là đáp án đúng, câu 1"]');
await p.select('select[aria-label="Thời gian trả lời, câu 1"]', "30");
await typeIn(p, 'input[aria-label="Điểm cơ bản, câu 1"]', "120");
await p.evaluate(() => document.querySelector(".qcard details summary").click()); await sleep(100);
await typeIn(p, 'textarea[placeholder^="Hiện cho học sinh"]', 'Vì "3·3", ra 9');
await sleep(300);
check(/Đọc được 1 câu hợp lệ/.test(await status(p)), "câu 1 hợp lệ mà chưa báo 'Đọc được 1 câu hợp lệ': " + await status(p));

// 3) Câu 2: nhiều đáp án đúng, không giới hạn thời gian
await clickBtn(p, "Thêm câu hỏi"); await sleep(300);
check(await p.evaluate(() => document.activeElement?.className.includes("qprompt")), "thêm câu xong phải focus vào đề bài của thẻ mới");
await p.keyboard.type("Số nguyên tố nào dưới 10?");
const second = (await p.$$(".qcard"))[1];
await second.evaluate((c) => [...c.querySelectorAll(".seg button")].find((x) => x.textContent.startsWith("Nhiều")).click());
await typeIn(p, 'input[aria-label="Phương án A, câu 2"]', "2");
await typeIn(p, 'input[aria-label="Phương án B, câu 2"]', "4");
await typeIn(p, 'input[aria-label="Phương án C, câu 2"]', "3");
await typeIn(p, 'input[aria-label="Phương án D, câu 2"]', "5");
await click(p, 'input[aria-label="Phương án A là đáp án đúng, câu 2"]');
await click(p, 'input[aria-label="Phương án C là đáp án đúng, câu 2"]');
await click(p, 'input[aria-label="Phương án D là đáp án đúng, câu 2"]');
await p.select('select[aria-label="Thời gian trả lời, câu 2"]', "none");
await sleep(300);
check(/Đọc được 2 câu hợp lệ/.test(await status(p)), "2 câu hợp lệ: " + await status(p));
check((await p.$$eval('.qcard:nth-child(2) input[type=checkbox]:checked', (a) => a.length)) === 3, "câu nhiều đáp án phải cho tích 3 ô");

// 4) Văn bản sinh ra đúng
let t = await table(p);
check(t.startsWith("type,prompt,a,b,c,d,correct,time,points,explanation"), "dòng tiêu đề sai: " + t.split("\n")[0]);
check(t.includes('single,Tính $x^2$ khi $x=3$?,6,"9, vì 3·3",12,,b,30,120,"Vì ""3·3"", ra 9"'), "dòng câu 1 sai:\n" + t);
check(/multi,Số nguyên tố nào dưới 10\?,2,4,3,5,a\|c\|d,không giới hạn,100,/.test(t), "dòng câu 2 sai:\n" + t);

// 5) Sửa ở dạng bảng (thêm câu 3) rồi quay lại biểu mẫu: thấy câu mới
await p.type('textarea[aria-label="Nội dung đề"]', "single,Thủ đô Việt Nam?,Hà Nội,Huế,,,a,20,100,\n"); // gõ cuối văn bản
await sleep(200);
await clickBtn(p, "Biểu mẫu"); await sleep(300);
let cs = await cards(p);
check(cs.length === 3 && cs[2].prompt === "Thủ đô Việt Nam?", "sửa ở dạng bảng không sang được biểu mẫu: " + JSON.stringify(cs));

// 6) Nhân bản câu 3, chuyển lên, xóa
await click(p, 'button[aria-label="Nhân bản câu 3"]'); await sleep(200);
cs = await cards(p); check(cs.length === 4 && cs[3].prompt === "Thủ đô Việt Nam?", "nhân bản sai: " + JSON.stringify(cs));
await click(p, 'button[aria-label="Chuyển câu 4 lên"]'); await click(p, 'button[aria-label="Chuyển câu 3 lên"]'); await sleep(200);
cs = await cards(p); check(cs.map((c) => c.prompt.slice(0, 6)).join("|") === "Tính $|Thủ đô|Số ngu|Thủ đô", "di chuyển sai: " + cs.map((c) => c.prompt.slice(0, 6)));
check(await p.$eval('button[aria-label="Chuyển câu 1 lên"]', (e) => e.disabled), "câu đầu không được chuyển lên");
await sleep(700); // chờ cuộn mượt xong, nếu không con trỏ có thể trúng nút khác
await click(p, 'button[aria-label="Xóa câu 3"]'); await sleep(400); // xóa ngay, có thanh Hoàn tác (không còn hộp thoại xác nhận)
cs = await cards(p); check(cs.length === 3 && !cs.some((c) => c.prompt.startsWith("Số nguyên")), "xóa câu sai: " + JSON.stringify(cs));
check(await p.$eval('[role="status"].sr-only', (e) => /Đã xóa câu 3/.test(e.textContent)), "thiếu thông báo cho trình đọc màn hình khi xóa câu");

// 7) Câu sai: bỏ đáp án đúng => báo lỗi sau khi rời thẻ, nút lưu bị khóa, "Đến câu cần sửa" dẫn tới thẻ lỗi
await typeIn(p, 'input[aria-label="Phương án A, câu 2"]', ""); // câu 2 là "Thủ đô" có đáp án đúng A: xóa ô A => đáp án đúng trỏ tới ô trống
await p.focus('input[aria-label="Phương án A, câu 3"]'); await sleep(300);
t = await txt(p);
check(/Câu 2: .*(không khớp|2 đến 4 phương án)/.test(t), "thiếu lỗi ngay trong thẻ câu 2 sau khi rời thẻ: " + (t.match(/Câu 2:.*/) || ["(không có)"])[0]);
check(/1 câu cần sửa/.test(t), "thiếu tổng số câu cần sửa");
check(await p.evaluate(() => [...document.querySelectorAll("button")].filter((x) => x.textContent.includes("Lưu vào kho") || x.textContent.includes("Chạy thử")).every((x) => x.disabled)), "đề có câu sai mà vẫn lưu/chạy thử được");
check(!!(await p.$(".qcard.bad")), "thẻ lỗi chưa được tô viền");
await typeIn(p, 'input[aria-label="Phương án A, câu 2"]', "Hà Nội"); await sleep(300);
check(!/cần sửa/.test(await txt(p)), "đã sửa mà vẫn báo lỗi");

// 8) Không chuyển sang biểu mẫu được khi văn bản không có dòng tiêu đề
await clickBtn(p, "Bảng / CSV"); await sleep(200);
await typeIn(p, 'textarea[aria-label="Nội dung đề"]', "chỉ là chữ lung tung\nkhông có tiêu đề");
await clickBtn(p, "Biểu mẫu"); await sleep(300);
t = await txt(p);
check(/Chưa chuyển sang Biểu mẫu được/.test(t) && !!(await p.$('textarea[aria-label="Nội dung đề"]')), "phải ở lại dạng bảng và báo lý do: " + t.slice(0, 200));

// 9) Dựng lại đề hợp lệ, lưu vào kho, mở lại ở biểu mẫu
await typeIn(p, 'textarea[aria-label="Nội dung đề"]', "type,prompt,a,b,c,d,correct,time,points,explanation\nsingle,Câu một?,Đ,S,,,a,20,100,\nmulti,Câu hai?,1,2,3,,a|b,30,100,Giải thích hai\n");
await clickBtn(p, "Biểu mẫu"); await sleep(300);
check((await cards(p)).length === 2, "đọc lại đề hợp lệ vào biểu mẫu thất bại");
await typeIn(p, 'input[placeholder^="Ví dụ: Toán 5"]', "Đề biểu mẫu thử");
await clickBtn(p, "Lưu vào kho"); await sleep(1500);
check(/Đã lưu/.test(await txt(p)), "lưu không thành công: " + (await txt(p)).slice(-200));
await p.reload(); await sleep(1500);
check(await p.evaluate(() => localStorage.getItem("quiz:editorMode")) === "form", "chưa nhớ cách soạn lần trước");

// 10) Điện thoại: không tràn ngang, các điều khiển đủ lớn
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.goto(`${BASE}/host`); await sleep(1200);
await goEditor(p); await clickBtn(p, "Biểu mẫu");
await clickBtn(p, "Dùng đề mẫu"); await sleep(500);
const over = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
check(over.sw <= over.cw + 1, `điện thoại: trang tràn ngang (${over.sw} > ${over.cw})`);
const small = await p.evaluate(() => [...document.querySelectorAll(".qcard button, .qcard select, .qcard input[type=text], .qcard textarea")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 36 || r.width < 36); }).map((e) => (e.getAttribute("aria-label") || e.textContent).slice(0, 30)));
check(small.length === 0, "điều khiển nhỏ hơn 36px trên điện thoại: " + small.slice(0, 5));
await p.screenshot({ path: `${OUT}/form-mobile.png` });
await p.setViewport({ width: 1100, height: 1000 }); await sleep(300);
await p.screenshot({ path: `${OUT}/form-desktop.png` });

console.log("Lỗi trang:", errs.length ? errs : "không có");
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Không có vấn đề");
await b.close(); process.exit(0);

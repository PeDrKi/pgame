// Trình soạn biểu mẫu nâng cao: dán nhiều câu từ Word (văn bản thường và HTML có tô đậm), hoàn tác xóa câu, kéo thả (chuột, cảm ứng) và bàn phím đổi thứ tự.
import { BASE, launchBrowser } from "../lib/env.mjs";
import { goEditor } from "../lib/h.mjs";
const OUT = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const txt = (p) => p.evaluate(() => document.body.innerText);
const clickBtn = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const click = async (p, sel) => { await p.$eval(sel, (e) => e.scrollIntoView({ block: "center" })); await sleep(150); await p.click(sel); };
const cards = (p) => p.$$eval(".qcard", (a) => a.map((c) => ({ prompt: c.querySelector("textarea.qprompt").value, correct: [...c.querySelectorAll(".optpick")].map((x, i) => (x.checked ? "ABCD"[i] : "")).join(""), n: c.querySelector("h3").innerText })));
const order = async (p) => (await cards(p)).map((c) => c.prompt.slice(0, 4)).join("|");
const live = (p) => p.$eval('.formed [role="status"].sr-only', (e) => e.textContent);
const table = async (p) => { await clickBtn(p, "Bảng / CSV"); await sleep(250); const v = await p.$eval('textarea[aria-label="Nội dung đề"]', (e) => e.value); await clickBtn(p, "Biểu mẫu"); await sleep(300); return v; };
const dialogOpen = (p) => p.$('[role="dialog"][aria-labelledby="wp-title"]').then((x) => !!x);

const p = await b.newPage(); await p.setViewport({ width: 1100, height: 2600 });
p.on("pageerror", (e) => errs.push(String(e)));
await p.goto(`${BASE}/host`); await p.evaluate(() => localStorage.clear()); await p.reload();
await p.waitForSelector('input[type="password"]'); await p.type('input[type="password"]', "dev-secret"); await p.keyboard.press("Enter"); await sleep(1500);
await goEditor(p); await clickBtn(p, "Biểu mẫu"); await sleep(300);

// ── 1) Dán văn bản thường nhiều câu
await clickBtn(p, "Dán từ Word"); await sleep(250);
check(await dialogOpen(p), "hộp thoại Dán từ Word không mở");
check(await p.evaluate(() => document.activeElement?.id === "wp-text"), "mở hộp thoại phải focus vào ô dán");
check(await p.$eval('[role="dialog"]', (e) => e.getAttribute("aria-modal") === "true"), "hộp thoại thiếu aria-modal");
check(await p.$eval('button[aria-haspopup="dialog"]', (e) => !!e), "nút mở thiếu aria-haspopup");
const SAMPLE = "Đề kiểm tra giữa kỳ\nCâu 1. Thủ đô của Việt Nam là gì?\nA. Huế\nB. Hà Nội\nC. Đà Nẵng\nĐáp án: B\nCâu 2: Số nguyên tố nào?\nA. 2\nB. 4\nC. 3\nD. 6\nĐáp án: A, C\nGiải thích: 2 và 3 là số nguyên tố\nCâu 3. Câu thiếu đáp án\nA. x\nB. y\n";
await p.$eval("#wp-text", (el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); }, SAMPLE);
await sleep(300);
let t = await txt(p);
check(/Đọc được\s*3\s*câu/.test(t), "phải đọc được 3 câu: " + (t.match(/Đọc được.*|Chưa đọc.*/) || ["?"])[0]);
check(/1 câu chưa có đáp án/.test(t), "thiếu cảnh báo câu chưa có đáp án");
check(/Bỏ qua 1 dòng/.test(t), "thiếu cảnh báo bỏ qua dòng tiêu đề");
check((await p.$$(".wp-list > li")).length === 3, "xem trước phải có 3 mục");
check(await p.$eval('[role="dialog"] .wp-list', (e) => /Phương án B \(đúng\)/.test(e.textContent)), "xem trước thiếu nhãn đáp án đúng cho trình đọc màn hình");
await p.select('select[aria-label="Thời gian mỗi câu sẽ thêm"]', "30");
await p.focus('input[aria-label="Điểm cơ bản mỗi câu sẽ thêm"]'); await p.keyboard.down("Control"); await p.keyboard.press("KeyA"); await p.keyboard.up("Control"); await p.keyboard.type("150");
await clickBtn(p, "Thêm 3 câu"); await sleep(400);
check(!(await dialogOpen(p)), "hộp thoại phải đóng sau khi thêm");
let cs = await cards(p);
check(cs.length === 3 && cs[0].prompt.startsWith("Thủ đô") && cs[0].correct === "B" && cs[1].correct === "AC", "thẻ sau khi dán sai: " + JSON.stringify(cs));
check(cs.length === 3, "thẻ trống đầu tiên phải được thay bằng các câu dán (có " + cs.length + " thẻ)");
check(/Đã thêm 3 câu/.test(await live(p)), "thiếu thông báo cho trình đọc màn hình sau khi dán: " + await live(p));
check(await p.evaluate(() => document.activeElement?.className.includes("qprompt")), "sau khi dán phải focus vào đề bài của câu đầu tiên mới");
const csv = await table(p);
check(csv.includes("multi,Số nguyên tố nào?,2,4,3,6,a|c,30,150,2 và 3 là số nguyên tố"), "CSV câu 2 sai:\n" + csv);
check(/single,Thủ đô của Việt Nam là gì\?,Huế,Hà Nội,Đà Nẵng,,b,30,150,/.test(csv), "CSV câu 1 sai:\n" + csv);
check(/1 câu cần sửa/.test(await txt(p)), "câu 3 thiếu đáp án phải được báo cần sửa");

// ── 2) Esc đóng hộp thoại, trả focus về nút mở
await clickBtn(p, "Dán từ Word"); await sleep(200);
await p.keyboard.type("Câu 1. dở dang"); await p.keyboard.press("Escape"); await sleep(200);
check(!(await dialogOpen(p)), "Esc phải đóng hộp thoại");
check(await p.evaluate(() => document.activeElement?.textContent.includes("Dán từ Word")), "đóng hộp thoại phải trả focus về nút Dán từ Word");
// Tab không thoát khỏi hộp thoại
await clickBtn(p, "Dán từ Word"); await sleep(200);
for (let i = 0; i < 7; i++) await p.keyboard.press("Tab");
check(await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), "Tab phải được giữ trong hộp thoại");
for (let i = 0; i < 3; i++) await p.keyboard.down("Shift"), await p.keyboard.press("Tab"), await p.keyboard.up("Shift");
check(await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), "Shift+Tab phải được giữ trong hộp thoại");
check(await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Thêm vào biểu mẫu"))?.disabled === true), "chưa có nội dung thì nút thêm phải khóa");

// ── 3) Dán HTML từ Word: phương án tô đậm/gạch chân là đáp án đúng
await p.$eval("#wp-text", (el) => { el.value = ""; el.dispatchEvent(new Event("input", { bubbles: true })); });
await p.focus("#wp-text");
await p.evaluate(() => {
  const html = "<html><body><p>Câu 1. Thủ đô nước Pháp?</p><p>A. Lyon</p><p>B. <b>Paris</b></p><p>C. Nice</p><p>Câu 2. 1+1 bằng?</p><p>A. <u>2</u></p><p>B. 3</p></body></html>";
  const dt = new DataTransfer(); dt.setData("text/html", html); dt.setData("text/plain", "Câu 1. Thủ đô nước Pháp?\nA. Lyon\nB. Paris\nC. Nice\nCâu 2. 1+1 bằng?\nA. 2\nB. 3");
  document.getElementById("wp-text").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
});
await sleep(300);
t = await txt(p);
check(/Đọc được\s*2\s*câu/.test(t), "dán HTML phải đọc được 2 câu: " + (t.match(/Đọc được.*|Chưa đọc.*/) || ["?"])[0]);
check(/đã nhận phương án đúng từ định dạng chữ/.test(t), "thiếu thông báo đã nhận dấu định dạng");
check(await p.$eval("#wp-text", (e) => /\*B\. Paris/.test(e.value) && /\*A\. 2/.test(e.value)), "ô dán phải chứa dấu * ở phương án in đậm/gạch chân: " + await p.$eval("#wp-text", (e) => e.value));
await clickBtn(p, "Thêm 2 câu"); await sleep(400);
cs = await cards(p);
check(cs.length === 5 && cs[3].prompt.startsWith("Thủ đô nước Pháp") && cs[3].correct.includes("B") && cs[4].correct.includes("A"), "dán HTML sai: " + JSON.stringify(cs.slice(3)));

// ── 4) Hoàn tác xóa câu
const base = await order(p); // 5 câu: Thủ |Số n|Câu |Thủ |1+1
let dlg = false; p.on("dialog", () => { dlg = true; });
await click(p, 'button[aria-label="Xóa câu 2"]'); await sleep(300);
check(!dlg, "xóa câu không được dùng hộp thoại xác nhận của trình duyệt nữa");
check((await cards(p)).length === 4, "xóa câu 2 không hiệu lực");
check(!!(await p.$(".formundo")) && /Đã xóa câu 2/.test(await txt(p)), "thiếu thanh Hoàn tác");
check(/Đã xóa câu 2/.test(await live(p)), "thiếu thông báo trình đọc màn hình khi xóa");
await clickBtn(p, "Hoàn tác"); await sleep(300);
check(await order(p) === base, "hoàn tác phải đưa câu về đúng vị trí 2: " + await order(p) + " ≠ " + base);
check(!(await p.$(".formundo")), "hết câu để hoàn tác thì thanh phải biến mất");
check(/Đã khôi phục câu 2/.test(await live(p)), "thiếu thông báo khi hoàn tác: " + await live(p));
// xóa hai câu rồi hoàn tác lần lượt (mới nhất trước)
await click(p, 'button[aria-label="Xóa câu 4"]'); await sleep(250);
await click(p, 'button[aria-label="Xóa câu 1"]'); await sleep(250);
check((await cards(p)).length === 3 && /và 1 câu xóa trước đó/.test(await txt(p)), "hai lần xóa phải xếp chồng để hoàn tác");
// Ctrl+Z khi đang gõ trong ô chữ KHÔNG hoàn tác việc xóa câu
await p.focus("textarea.qprompt"); await p.keyboard.down("Control"); await p.keyboard.press("KeyZ"); await p.keyboard.up("Control"); await sleep(250);
check((await cards(p)).length === 3, "Ctrl+Z trong ô nhập không được khôi phục câu đã xóa");
// Ctrl+Z khi tiêu điểm ở ngoài ô nhập => hoàn tác
await p.evaluate(() => document.activeElement?.blur());
await p.keyboard.down("Control"); await p.keyboard.press("KeyZ"); await p.keyboard.up("Control"); await sleep(300);
check((await cards(p)).length === 4 && (await cards(p))[0].prompt.startsWith("Thủ đô của"), "Ctrl+Z ngoài ô nhập phải khôi phục câu xóa gần nhất: " + await order(p));
await clickBtn(p, "Hoàn tác"); await sleep(300);
check(await order(p) === base, "hoàn tác hai lần phải về nguyên trạng: " + await order(p));
// đóng thanh Hoàn tác bằng nút ×
await click(p, 'button[aria-label="Xóa câu 5"]'); await sleep(250);
await click(p, 'button[aria-label="Bỏ qua, không hoàn tác nữa"]'); await sleep(200);
check(!(await p.$(".formundo")), "nút đóng phải tắt thanh Hoàn tác");
const seed5 = async () => {
  await sleep(1200); await goEditor(p); await clickBtn(p, "Biểu mẫu"); await sleep(300);
  await clickBtn(p, "Dán từ Word"); await sleep(200);
  const FIVE = [1, 2, 3, 4, 5].map((n) => `Câu ${n}. Mục số ${n}\nA. Đ\nB. S\nĐáp án: A`).join("\n");
  await p.$eval("#wp-text", (el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); }, FIVE); await sleep(300);
  await clickBtn(p, "Thêm 5 câu"); await sleep(400);
};
await p.reload(); // bỏ thay đổi chưa lưu
await seed5();
check(await order(p) === "Mục |Mục |Mục |Mục |Mục ", "dựng 5 câu thất bại");
const nums = async () => (await cards(p)).map((c) => c.prompt.replace("Mục số ", "")).join("");
check(await nums() === "12345", "thứ tự ban đầu: " + await nums());

// ── 5) Kéo thả bằng chuột
const center = (sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
const cardMid = (n, f = 0.75) => p.$$eval(".qcard", (a, n, f) => { const r = a[n].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height * f }; }, n, f);
const dragMouse = async (fromNo, toIdx, hold = false, f = 0.75) => {
  const h = await center(`.qcard:nth-child(${fromNo}) .draghandle`); const to = await cardMid(toIdx, f);
  await p.mouse.move(h.x, h.y); await p.mouse.down();
  for (let i = 1; i <= 8; i++) { await p.mouse.move(h.x, h.y + ((to.y - h.y) * i) / 8); await sleep(20); }
  if (hold) return;
  await p.mouse.up(); await sleep(350);
};
await p.evaluate(() => window.scrollTo(0, 0)); await sleep(200);
await dragMouse(1, 2); // kéo câu 1 xuống dưới câu 3
check(await nums() === "23145", "kéo chuột câu 1 xuống sau câu 3 sai: " + await nums());
check(/Câu 1 đã chuyển xuống vị trí 3/.test(await live(p)), "thiếu thông báo sau khi kéo: " + await live(p));
check(await p.evaluate(() => document.activeElement?.classList.contains("draghandle")), "sau khi kéo, focus phải về nút nắm");
await dragMouse(3, 0, false, 0.25); // kéo câu 3 (đang là "1") lên trước câu đầu
check(await nums() === "12345", "kéo câu 3 lên trước câu đầu sai: " + await nums());
// huỷ bằng Esc
await dragMouse(1, 3, true); await sleep(150);
check(!!(await p.$(".qcard.dragging")) && !!(await p.$(".qcard.drop-after, .qcard.drop-before")), "đang kéo phải hiện dấu thả");
await p.keyboard.press("Escape"); await p.mouse.up(); await sleep(300);
check(await nums() === "12345" && !(await p.$(".qcard.dragging")), "Esc phải huỷ kéo thả: " + await nums());
// nhấp không kéo thì không đổi
const h1 = await center(".qcard:nth-child(2) .draghandle"); await p.mouse.click(h1.x, h1.y); await sleep(200);
check(await nums() === "12345", "nhấp vào nút nắm không được làm đổi thứ tự");

// ── 6) Bàn phím trên nút nắm
await p.focus(".qcard:nth-child(3) .draghandle"); await p.keyboard.press("ArrowUp"); await sleep(300);
check(await nums() === "13245", "ArrowUp phải đưa câu 3 lên vị trí 2: " + await nums());
check(await p.evaluate(() => document.activeElement?.classList.contains("draghandle") && document.activeElement.closest(".qcard")?.querySelector("textarea.qprompt").value.endsWith("3")), "sau ArrowUp focus phải ở nút nắm của câu vừa chuyển");
await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowDown"); await sleep(300);
check(await nums() === "12435", "ArrowDown hai lần sai: " + await nums());
check(/chuyển xuống vị trí 4/.test(await live(p)), "thiếu thông báo khi chuyển bằng bàn phím: " + await live(p));
check((await cards(p))[0].n === "Câu 1" && (await cards(p))[4].n === "Câu 5", "số thứ tự câu phải được đánh lại");

// ── 7) Cảm ứng (điện thoại)
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await p.goto(`${BASE}/host`); await seed5();
await p.evaluate(() => window.scrollTo(0, 0)); await sleep(200);
await p.$eval(".qcard:nth-child(1) .draghandle", (e) => e.scrollIntoView({ block: "start" })); await sleep(250);
const th = await center(".qcard:nth-child(1) .draghandle");
const sizeH = await p.$eval(".qcard:nth-child(1) .draghandle", (e) => { const r = e.getBoundingClientRect(); return [r.width, r.height]; });
check(sizeH[0] >= 36 && sizeH[1] >= 36, "nút nắm nhỏ hơn 36px: " + sizeH);
const before = await nums();
await p.touchscreen.touchStart(th.x, th.y);
for (let i = 1; i <= 6; i++) { await p.touchscreen.touchMove(th.x, th.y + ((780 - th.y) * i) / 6); await sleep(30); }
await sleep(1200); // giữ sát mép dưới: trang tự cuộn khi kéo
await p.touchscreen.touchEnd(); await sleep(400);
const after = await nums();
check(after !== before || (console.log("  (cảm ứng: thứ tự không đổi, trước:", before, "sau:", after, ")"), false), "kéo bằng cảm ứng không đổi thứ tự được");
const over = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
check(over.sw <= over.cw + 1, `điện thoại: trang tràn ngang (${over.sw} > ${over.cw})`);
await p.evaluate(() => window.scrollTo(0, 0)); await sleep(200);
await p.screenshot({ path: `${OUT}/formx-mobile.png` });

console.log("Lỗi trang:", errs.length ? errs : "không có");
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Không có vấn đề");
await b.close(); process.exit(0);

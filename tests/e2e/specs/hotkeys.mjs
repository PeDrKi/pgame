import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { useSample, fillJoin } from "../lib/h.mjs";
const OUT = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await launchBrowser();
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const mk = async (w, h, isolated = false) => { const p = isolated ? await (await browser.createBrowserContext()).newPage() : await browser.newPage(); await p.setViewport({ width: w, height: h }); p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text())); return p; };
const body = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const clickText = (p, t) => p.evaluate((t) => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith(t) && !x.disabled); if (b) b.click(); return !!b; }, t);
const chord = async (p, mods, key) => { for (const m of mods) await p.keyboard.down(m); await p.keyboard.press(key); for (const m of mods.reverse()) await p.keyboard.up(m); };

// ---------- Giảng viên: chuyển mục, bảng phím tắt ----------
// Ô tìm trong Kho chỉ hiện khi có từ 3 đề: tự tạo đủ đề để không phụ thuộc kịch bản chạy trước
{
  const Q = (t) => ({ type: "single", prompt: t, options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], correct: ["a"], timeLimitSec: 20, points: 100 });
  const have = (await (await fetch(`${BASE}/api/quizzes`, { headers: { authorization: "Bearer dev-secret" } })).json()).quizzes?.length ?? 0;
  for (let i = have; i < 3; i++) await fetch(`${BASE}/api/quizzes`, { method: "POST", headers: { authorization: "Bearer dev-secret", "content-type": "application/json" }, body: JSON.stringify({ title: `Đề phím tắt ${i}`, questions: [Q("Câu " + i)] }) });
}
const host = await mk(1280, 900);
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload();
await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
await chord(host, ["Shift"], "Digit3"); await sleep(400);
check(/Báo cáo/.test(await host.$eval(".tnav [aria-current=page]", (e) => e.textContent)), "Shift+3 không sang Báo cáo");
await chord(host, ["Shift"], "Digit2"); await sleep(500);
check(/Kho bộ đề/.test(await host.$eval(".tnav [aria-current=page]", (e) => e.textContent)), "Shift+2 không sang Kho bộ đề");
await chord(host, ["Shift"], "Slash"); await sleep(300);
check(!!(await host.$('[role=dialog][aria-label="Phím tắt"]')), "Shift+/ không mở bảng phím tắt");
check(/Shift\+?1|Shift\+1/.test(await body(host)) || (await body(host)).includes("Soạn đề mới"), "bảng phím tắt thiếu nội dung");
await host.screenshot({ path: `${OUT}/70-hotkey-help.png` });
await host.keyboard.press("Escape"); await sleep(300);
check(!(await host.$('[role=dialog][aria-label="Phím tắt"]')), "Esc không đóng bảng phím tắt");
// Kho: "/" vào ô tìm, và khi đang gõ trong ô thì chữ vẫn gõ bình thường (không bị phím tắt nuốt)
await host.keyboard.press("Slash"); await sleep(200);
check(await host.evaluate(() => document.activeElement?.getAttribute("type") === "search"), "phím / không nhảy vào ô tìm (cần ≥3 đề trong kho)");
await host.keyboard.type("n/q"); await sleep(200);
check((await host.$eval('input[type="search"]', (e) => e.value)) === "n/q", "đang gõ trong ô tìm mà phím tắt vẫn chạy");
await host.$eval('input[type="search"]', (e) => e.blur()); await host.evaluate(() => { const i = document.querySelector('input[type="search"]'); i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true })); });
await chord(host, ["Shift"], "KeyN"); await sleep(500);
check(/Soạn đề mới/.test(await body(host)), "Shift+N không mở trình soạn");
// Editor: Ctrl+S lưu
const ta = await host.$("textarea");
await host.type('input[type="text"]', "Đề phím tắt");
await ta.type("type,prompt,a,b,c,d,correct,time,points\nsingle,Hai cộng hai?,3,4,5,6,b,15,100\n"); await sleep(400);
await chord(host, ["Control"], "KeyS"); await sleep(1000);
check(/Đã lưu vào kho/.test(await body(host)), "Ctrl+S trong trình soạn không lưu: " + (await body(host)).slice(0, 200));
await host.screenshot({ path: `${OUT}/71-editor-ctrl-s.png` });
// dọn đề thử
await host.click(".phead .btn.ghost"); await sleep(600);

// ---------- Tạo phòng bằng Ctrl+Enter ----------
await host.evaluate(() => document.querySelector(".tnav button").click()); await sleep(500);
await useSample(host); await sleep(200);
for (let k = 0; k < 3; k++) { await host.evaluate((k) => document.querySelectorAll(".checks input[type=checkbox]")[k].click(), k); await sleep(120); } // tắt đảo để A-D khớp đề gốc
await host.evaluate(() => document.activeElement?.blur?.());
await chord(host, ["Control"], "Enter");
await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 }).catch(() => check(false, "Ctrl+Enter không tạo được phòng"));
const pin = (await body(host)).match(/PIN[\s|]*(\d{6})/)?.[1];
console.log("PIN", pin);

const ps = [];
for (const n of ["An", "Bình"]) {
  const p = await mk(1000, 800, true);
  await p.goto(`${BASE}/p/${pin}`); await p.waitForSelector("#j-name");
  await p.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent.includes("Vào chơi")), { timeout: 8000 });
  await fillJoin(p, "ab12" + n); // gõ chữ a, b, 1, 2 vào ô nhập: không được bị coi là chọn đáp án
  await p.focus("#j-alias"); await p.keyboard.down("Control"); await p.keyboard.press("KeyA"); await p.keyboard.up("Control"); await p.keyboard.press("Backspace");
  await fillJoin(p, n);
  await clickText(p, "Vào chơi"); await p.waitForFunction(() => document.body.innerText.includes("Đã vào phòng"), { timeout: 8000 });
  ps.push(p);
}
await sleep(1500);
// phòng chờ: Shift+L khóa/mở, Shift+Q mở QR, Esc đóng
await chord(host, ["Shift"], "KeyL"); await sleep(500);
check(/Mở phòng/.test(await body(host)), "Shift+L không khóa phòng");
await chord(host, ["Shift"], "KeyL"); await sleep(500);
check(/Khóa phòng/.test(await body(host)), "Shift+L lần hai không mở phòng");
await chord(host, ["Shift"], "KeyQ"); await sleep(400);
check(!!(await host.$(".qroverlay")), "Shift+Q không mở QR");
await chord(host, ["Shift"], "KeyL"); await sleep(300);
check(/Khóa phòng/.test(await body(host)), "phím tắt vẫn chạy khi hộp thoại QR đang mở");
await host.keyboard.press("Escape"); await sleep(300);
check(!(await host.$(".qroverlay")), "Esc không đóng QR");
// Space bắt đầu
await host.keyboard.press("Space"); await sleep(1000);
check(/Câu 1\/5/.test(await body(host)), "Space không bắt đầu: " + (await body(host)).slice(0, 160));
// Space khi đang có câu hỏi KHÔNG được kết thúc câu (chỉ Ctrl+Enter)
await sleep(900); await host.keyboard.press("Space"); await sleep(600);
check(/Câu 1\/5/.test(await body(host)) && !/Top 5/.test(await body(host)), "Space đã kết thúc câu hỏi đang chạy");
// học sinh: A-D / 1-4
await ps[0].waitForFunction(() => document.body.innerText.includes("Câu 1/5"), { timeout: 8000 });
check((await ps[0].$$eval("button.opt .shape", (a) => a.map((x) => x.textContent).join(""))) === "ABCD", "nút đáp án phải hiện chữ A-D khớp phím tắt");
await ps[0].screenshot({ path: `${OUT}/72-player-keyhints.png` });
// học sinh xem bảng phím tắt: chỉ thấy phần của học sinh; đang mở bảng thì phím A-D không chọn đáp án
await ps[0].keyboard.down("Shift"); await ps[0].keyboard.press("Slash"); await ps[0].keyboard.up("Shift"); await sleep(300);
const st = await ps[0].evaluate(() => document.querySelector('[role=dialog][aria-label="Phím tắt"]')?.innerText ?? "");
check(/học sinh \(khi làm bài\)/i.test(st) && !/giảng viên/i.test(st) && !/Shift\+L/.test(st), "bảng phím tắt của học sinh sai nội dung: " + st.slice(0, 200));
await ps[0].screenshot({ path: `${OUT}/74-student-help.png` });
await ps[0].keyboard.press("KeyA"); await sleep(200);
check(!(await ps[0].$$eval("button.opt.sel", (a) => a.length)), "bảng phím tắt đang mở mà phím A vẫn chọn đáp án");
await ps[0].keyboard.press("Escape"); await sleep(200);
check(!(await ps[0].$('[role=dialog]')), "Esc không đóng bảng phím tắt của học sinh");
// giảng viên: bảng phím tắt đủ cả phần giảng viên lẫn học sinh
await host.keyboard.down("Shift"); await host.keyboard.press("Slash"); await host.keyboard.up("Shift"); await sleep(300);
const ht = await host.evaluate(() => document.querySelector('[role=dialog][aria-label="Phím tắt"]')?.innerText ?? "");
check(/điều khiển phòng/i.test(ht) && /kho bộ đề/i.test(ht) && /học sinh \(khi làm bài\)/i.test(ht), "bảng phím tắt giảng viên thiếu phần: " + ht.slice(0, 120));
await host.screenshot({ path: `${OUT}/75-host-all-keys.png` });
await host.keyboard.press("Escape"); await sleep(200);
// chọn đáp án bằng phím trần (không Shift): A cho An, 2 cho Bình
await ps[0].keyboard.press("KeyA"); await ps[1].keyboard.press("Digit2"); await sleep(600);
check(/Đã trả lời 2\/2|Top 5/.test(await body(host)), "học sinh bấm phím mà host không thấy trả lời: " + (await body(host)).slice(0, 200));
await host.waitForFunction(() => document.body.innerText.includes("Top 5"), { timeout: 8000 }).catch(() => check(false, "không sang màn hình đáp án"));
let t0 = await ps[0].evaluate(() => document.body.innerText);
check(/Đúng!/.test(t0), "An chọn A bằng phím phải đúng: " + t0.slice(0, 200));
check(/Chưa đúng/.test(await ps[1].evaluate(() => document.body.innerText)), "Bình chọn 2 (Huế) phải chưa đúng");
// đã chọn xong rồi bấm tiếp phím chữ: không được đổi đáp án / không lỗi
await ps[0].keyboard.press("KeyB"); await sleep(200);
// Space nhanh hai lần ngay khi sang màn hình đáp án: chỉ được tiến 1 câu (khoảng chờ chống bấm đúp)
await sleep(800);
await host.keyboard.press("Space"); await host.keyboard.press("Space"); await sleep(1200);
check(/Câu 2\/5/.test(await body(host)), "sau Space đôi phải ở câu 2: " + (await body(host)).slice(0, 120));
// câu 2: Ctrl+Enter kết thúc câu sớm khi chưa ai trả lời
await sleep(900);
await chord(host, ["Control"], "Enter");
await host.waitForFunction(() => document.body.innerText.includes("Top 5"), { timeout: 8000 }).catch(() => check(false, "Ctrl+Enter không kết thúc câu"));
await sleep(800); await host.keyboard.press("Space"); await sleep(1200); // sang câu 3
await sleep(800);
await ps[0].keyboard.down("Shift"); await ps[0].keyboard.press("KeyB"); await ps[0].keyboard.up("Shift"); // Shift+B cũng chọn B
await ps[1].keyboard.press("Digit1"); await sleep(600);
await host.waitForFunction(() => document.body.innerText.includes("Top 5"), { timeout: 8000 }).catch(() => check(false, "câu 3 không kết thúc sau khi 2 em chọn"));
check(/Đúng!/.test(await ps[0].evaluate(() => document.body.innerText)), "Shift+B phải chọn B (Sao Thủy) và đúng");
await sleep(800); await host.keyboard.press("Space"); await sleep(1200); // câu 4 (nhiều đáp án)
await ps[0].waitForFunction(() => document.body.innerText.includes("Câu 4/5"), { timeout: 8000 });
await ps[0].keyboard.press("KeyA"); await ps[0].keyboard.press("KeyC"); await sleep(200);
check((await ps[0].$$eval("button.opt.sel", (a) => a.length)) === 2, "câu nhiều đáp án: A,C phải được bật");
await ps[0].keyboard.press("KeyC"); await sleep(150);
check((await ps[0].$$eval("button.opt.sel", (a) => a.length)) === 1, "bấm C lần hai phải bỏ chọn");
await ps[0].keyboard.press("KeyC"); await ps[0].keyboard.press("Enter"); await sleep(500);
check(/Đã gửi|Chờ kết quả|Đang gửi/.test(await ps[0].evaluate(() => document.body.innerText)), "Enter không gửi đáp án nhiều lựa chọn");
await ps[1].keyboard.press("KeyB"); await ps[1].keyboard.down("Control"); await ps[1].keyboard.press("Enter"); await ps[1].keyboard.up("Control"); await sleep(500);
await host.waitForFunction(() => document.body.innerText.includes("Top 5"), { timeout: 8000 }).catch(() => check(false, "câu 4 không kết thúc"));
check(/Đúng!/.test(await ps[0].evaluate(() => document.body.innerText)), "An chọn A+C bằng phím phải đúng");
// Shift+E kết thúc buổi (có hộp xác nhận)
host.once("dialog", (d) => d.accept());
await chord(host, ["Shift"], "KeyE"); await sleep(1500);
check(/Kết thúc/.test(await body(host)) && /Xem báo cáo/.test(await body(host)), "Shift+E không kết thúc buổi: " + (await body(host)).slice(0, 160));
await host.screenshot({ path: `${OUT}/73-host-finished.png` });

if (errs.length) console.log("Lỗi console:", errs.slice(0, 5)); else console.log("Lỗi console: không có");
await browser.close();
if (problems.length) { console.log("Vấn đề:\n- " + problems.join("\n- ")); process.exit(1); } else console.log("Vấn đề: không có");

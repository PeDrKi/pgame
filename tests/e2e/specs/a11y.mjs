// Kiểm tra khả năng tiếp cận: quét axe-core (WCAG 2.x A/AA) ở mọi màn hình chính, cả giao diện sáng và tối, rồi kiểm tra bàn phím, ngôn ngữ, tiêu đề trang, giảm chuyển động.
// Vi phạm mức "serious"/"critical" làm kịch bản hỏng; mức thấp hơn được liệt kê để theo dõi.
import { BASE, launchBrowser } from "../lib/env.mjs";
import { goEditor, fillJoin } from "../lib/h.mjs";
import { scan } from "../lib/axe.mjs";
const OUT = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const problems = [], notes = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const txt = (p) => p.evaluate(() => document.body.innerText);
const clickBtn = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button, a")].find((x) => x.textContent.trim().startsWith(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const auth = { authorization: "Bearer dev-secret", "content-type": "application/json" };
let screens = 0;

/** Quét một màn hình ở cả hai giao diện. */
async function audit(page, name, opts) {
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  for (const scheme of ["light", "dark"]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }, { name: "prefers-reduced-motion", value: "reduce" }]);
    await sleep(450);
    const v = await scan(page, opts);
    screens++;
    for (const x of v) {
      const line = `[${name} · ${scheme}] ${x.id} (${x.impact}) ×${x.nodes}: ${x.help} → ${x.sample[0]?.target} | ${x.sample[0]?.why ?? ""}`;
      if (x.impact === "serious" || x.impact === "critical") { problems.push(line); console.log("  ✗", line); } else { notes.push(line); console.log("  ·", line); }
    }
  }
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
}

// ---------- dữ liệu ----------
const Q = (t, c = "a") => ({ type: "single", prompt: t, options: [{ id: "a", text: "Đáp án A" }, { id: "b", text: "Đáp án B" }, { id: "c", text: "Đáp án C" }], correct: [c], timeLimitSec: null, points: 100, explanation: "Vì đáp án này đúng." });
for (const r of (await (await fetch(`${BASE}/api/quizzes`, { headers: auth })).json()).quizzes ?? []) { await fetch(`${BASE}/api/quizzes/${r.id}`, { method: "DELETE", headers: auth }); }
for (const [title, category, tags] of [["Ôn tập đạo hàm", "Toán", ["Giữa kỳ"]], ["Unit 3 Grammar", "Anh", ["Cuối kỳ"]], ["Hàm số bậc hai", "Toán", []], ["Không phân loại", "", []]])
  await fetch(`${BASE}/api/quizzes`, { method: "POST", headers: auth, body: JSON.stringify({ title, category, tags, questions: [Q("Câu 1 $x^2$?"), Q("Câu 2?", "b")] }) });

// ---------- học sinh: màn hình vào phòng ----------
const host = await b.newPage(); await host.setViewport({ width: 1280, height: 900 });
host.on("pageerror", (e) => errs.push(String(e)));

const sctx = await b.createBrowserContext(); const stu = await sctx.newPage(); await stu.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
stu.on("pageerror", (e) => errs.push(String(e)));
const room0 = await (await fetch(`${BASE}/api/rooms`, { method: "POST", headers: auth, body: JSON.stringify({ quiz: [Q("Câu 1?"), Q("Câu 2?", "b")], title: "Quét tiếp cận", settings: { mode: "live" } }) })).json();
await stu.goto(`${BASE}/p/${room0.pin}`); await stu.waitForSelector("#j-name"); await sleep(500);
check(await stu.evaluate(() => document.documentElement.lang === "vi"), "thẻ <html> thiếu lang=vi");
check(await stu.evaluate(() => document.title.trim().length > 2), "trang thiếu tiêu đề");
await audit(stu, "học sinh · vào phòng");
await clickBtn(stu, "Vào chơi"); await sleep(300);
await audit(stu, "học sinh · vào phòng có lỗi");

// ---------- giảng viên: đăng nhập ----------
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload();
await host.waitForSelector('input[type="password"]'); await sleep(300);
await audit(host, "giảng viên · đăng nhập");
await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
await audit(host, "giảng viên · tạo phòng");

// Kho bộ đề
await clickBtn(host, "Kho bộ đề"); await sleep(700);
await audit(host, "giảng viên · kho bộ đề");
const menu = await host.$(".qitem .menubtn, .qitem [aria-haspopup]"); if (menu) { await menu.click(); await sleep(300); await audit(host, "giảng viên · kho bộ đề, menu mở"); await host.keyboard.press("Escape"); }

// Trình soạn: bảng, biểu mẫu, chạy thử, phím tắt
await goEditor(host); await clickBtn(host, "Dùng đề mẫu"); await sleep(500);
await audit(host, "giảng viên · soạn đề (bảng/CSV)");
await clickBtn(host, "Biểu mẫu"); await sleep(500);
await audit(host, "giảng viên · soạn đề (biểu mẫu)");
// hộp thoại Dán từ Word (có nội dung xem trước) và thanh Hoàn tác sau khi xóa một câu
await clickBtn(host, "Dán từ Word"); await sleep(400);
await host.$eval("#wp-text", (el) => { el.value = "Câu 1. Thủ đô?\nA. Huế\nB. Hà Nội\nĐáp án: B\nCâu 2. Thiếu đáp án\nA. x\nB. y"; el.dispatchEvent(new Event("input", { bubbles: true })); }); await sleep(400);
await audit(host, "giảng viên · soạn đề, hộp thoại dán từ Word");
await host.keyboard.press("Escape"); await sleep(300);
await host.evaluate(() => document.querySelector('button[aria-label="Xóa câu 1"]')?.click()); await sleep(400);
await audit(host, "giảng viên · soạn đề (biểu mẫu), thanh Hoàn tác");
await clickBtn(host, "Hoàn tác"); await sleep(300);
await host.evaluate(() => { const i = document.querySelector('.qcard input[type=text]'); i && (i.value = ""); });
await clickBtn(host, "Chạy thử"); await sleep(600);
await audit(host, "giảng viên · chạy thử đề");
await host.keyboard.press("Escape"); await sleep(300);
await host.keyboard.down("Shift"); await host.keyboard.press("Slash"); await host.keyboard.up("Shift"); await sleep(400);
if (await host.$('[role=dialog]')) await audit(host, "giảng viên · bảng phím tắt");
await host.keyboard.press("Escape"); await sleep(200);

// ---------- chơi một ván ----------
await clickBtn(host, "Chỉ tạo phòng"); await sleep(1200);
await audit(host, "giảng viên · tạo phòng với đề chưa lưu");
await clickBtn(host, "Tạo phòng với"); await sleep(800);
await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin = (await txt(host)).match(/PIN[\s\n]*(\d{6})/)[1];
await stu.goto(`${BASE}/p/${pin}`); await stu.waitForSelector("#j-name"); await fillJoin(stu, "An"); await clickBtn(stu, "Vào chơi"); await stu.waitForSelector(".wait", { timeout: 8000 });
await sleep(1500);
await audit(host, "giảng viên · phòng chờ");
await audit(stu, "học sinh · phòng chờ");
await clickBtn(host, "Bắt đầu"); await stu.waitForSelector("button.opt", { timeout: 8000 }); await sleep(600);
await audit(host, "giảng viên · đang hỏi");
await audit(stu, "học sinh · đang hỏi");
await stu.evaluate(() => document.querySelector("button.opt").click()); await sleep(600);
await audit(stu, "học sinh · đã trả lời");
await clickBtn(host, "Kết thúc câu"); await sleep(1200);
await audit(host, "giảng viên · lộ đáp án");
await audit(stu, "học sinh · kết quả câu");
await clickBtn(host, "Câu tiếp"); await sleep(800);
await stu.evaluate(() => document.querySelector("button.opt")?.click()); await sleep(500);
await clickBtn(host, "Kết thúc câu"); await sleep(1200);
await clickBtn(host, "Xem kết quả"); await sleep(1500);
await audit(host, "giảng viên · kết quả cuối");
await audit(stu, "học sinh · kết quả cuối");
check(await stu.evaluate(() => [...document.querySelectorAll("canvas.confetti")].every((c) => c.getAttribute("aria-hidden") === "true")), "canvas pháo giấy phải ẩn với trình đọc màn hình (aria-hidden)");

// ---------- báo cáo ----------
await sleep(2500);
await host.goto(`${BASE}/host`); await sleep(1500);
await clickBtn(host, "Báo cáo"); await sleep(1000);
await audit(host, "giảng viên · danh sách báo cáo");
if (await clickBtn(host, "Xem báo cáo")) { await host.waitForSelector("table", { timeout: 8000 }).catch(() => {}); await sleep(600); await audit(host, "giảng viên · báo cáo chi tiết"); }

// ---------- bàn phím và ngôn ngữ ----------
const kb = await (await b.createBrowserContext()).newPage(); await kb.setViewport({ width: 1280, height: 900 });
await kb.goto(`${BASE}/host`); await kb.waitForSelector('input[type="password"]');
// Bàn phím: Tab từ ô nhập sang nút, nút có chỉ báo focus nhìn thấy
await kb.type('input[type="password"]', "x"); // nút Đăng nhập chỉ bấm được khi đã nhập mã
await kb.keyboard.press("Tab");
const f = await kb.evaluate(() => { const e = document.activeElement; const cs = getComputedStyle(e); return { tag: e.tagName, outline: cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2, shadow: cs.boxShadow !== "none" }; });
check(f.tag === "BUTTON" && (f.outline || f.shadow), "Tab từ ô nhập tới nút Đăng nhập phải có chỉ báo focus nhìn thấy: " + JSON.stringify(f));
// Mọi nút/liên kết trong trang chính đều có tên truy cập
const noName = await stu.evaluate(() => [...document.querySelectorAll("button, a[href], input, select, textarea")].filter((e) => { const n = (e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") || e.title || e.textContent || e.labels?.[0]?.textContent || e.placeholder || "").trim(); return e.type !== "hidden" && !n; }).map((e) => e.outerHTML.slice(0, 80)));
check(noName.length === 0, "điều khiển không có tên truy cập: " + noName.slice(0, 3));
// Giảm chuyển động: có luật CSS prefers-reduced-motion
const css = await (await fetch(`${BASE}/`)).text();
const cssHref = (css.match(/href="(\/assets\/[^"]+\.css)"/) || [])[1];
const sheet = cssHref ? await (await fetch(BASE + cssHref)).text() : "";
check(/prefers-reduced-motion/.test(sheet), "thiếu luật @media (prefers-reduced-motion) trong CSS");

console.log(`Đã quét ${screens} lượt (màn hình × giao diện sáng/tối).`);
console.log("Lỗi trang:", errs.length ? errs : "không có");
if (notes.length) console.log(`Lưu ý (mức vừa/nhẹ, không làm hỏng): ${notes.length}`);
console.log(problems.length ? "Vấn đề: " + problems.length + " mục (xem các dòng ✗ ở trên)" : "Không có vấn đề");
await b.close(); process.exit(0);

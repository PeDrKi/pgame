// Màn hình vào phòng: họ tên + MSSV bắt buộc, biệt danh tùy chọn; lỗi từng ô; nhớ lần trước; giảng viên thấy họ tên + MSSV.
import { BASE, launchBrowser } from "../lib/env.mjs";
import { useSample } from "../lib/h.mjs";
const OUT = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await launchBrowser();
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const txt = (p) => p.evaluate(() => document.body.innerText);
const clickText = (p, t) => p.evaluate((t) => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith(t) && !x.disabled); if (b) b.click(); return !!b; }, t);
const val = (p, sel) => p.$eval(sel, (e) => e.value);
const setv = async (p, sel, v) => { await p.focus(sel); await p.keyboard.down("Control"); await p.keyboard.press("KeyA"); await p.keyboard.up("Control"); await p.keyboard.press("Backspace"); if (v) await p.type(sel, v); };

const host = await browser.newPage(); await host.setViewport({ width: 1280, height: 800 });
host.on("pageerror", (e) => errs.push(String(e)));
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload();
await host.waitForSelector('input[type="password"]'); await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
await useSample(host); await sleep(200);
await clickText(host, "Tạo phòng với");
await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin = (await txt(host)).match(/PIN[\s\n]*(\d{6})/)[1];

const ctx = await browser.createBrowserContext();
const s = await ctx.newPage(); await s.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
s.on("pageerror", (e) => errs.push(String(e)));
await s.goto(`${BASE}/p/${pin}`); await s.waitForSelector("#j-name");
await s.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent.includes("Vào chơi")), { timeout: 8000 });

// Nhãn và thuộc tính truy cập
const meta = await s.evaluate(() => ["j-name", "j-sid", "j-alias"].map((id) => { const e = document.getElementById(id); const l = document.querySelector(`label[for="${id}"]`); return { id, label: l?.textContent.trim(), req: e?.required, autocomplete: e?.autocomplete }; }));
check(meta[0].label?.startsWith("Họ và tên") && meta[0].req, "ô Họ và tên thiếu nhãn/required: " + JSON.stringify(meta[0]));
check(meta[1].label?.startsWith("Mã sinh viên") && meta[1].req, "ô MSSV thiếu nhãn/required: " + JSON.stringify(meta[1]));
check(meta[2].label?.startsWith("Biệt danh") && /không bắt buộc/.test(meta[2].label) && !meta[2].req, "ô Biệt danh phải ghi rõ không bắt buộc: " + JSON.stringify(meta[2]));
check(meta[0].autocomplete === "name", "họ tên nên có autocomplete=name");
await s.screenshot({ path: `${OUT}/ident-1-form.png` });

// Chưa nhập gì: bấm Vào chơi => lỗi cả hai ô bắt buộc, focus vào ô lỗi đầu tiên, không gửi lên máy chủ
await clickText(s, "Vào chơi"); await sleep(300);
let t = await txt(s);
check(/Nhập họ và tên/.test(t) && /Nhập mã sinh viên/.test(t), "thiếu lỗi khi bỏ trống: " + t.slice(0, 200));
check(await s.evaluate(() => document.activeElement?.id === "j-name"), "chưa focus vào ô lỗi đầu tiên");
check(await s.evaluate(() => document.getElementById("j-name").getAttribute("aria-invalid") === "true" && !!document.getElementById("j-name").getAttribute("aria-describedby")), "ô lỗi thiếu aria-invalid/aria-describedby");
check(!(await s.$(".wait")), "bỏ trống mà vẫn vào phòng");

// Sai định dạng
await setv(s, "#j-name", "An 7"); await setv(s, "#j-sid", "12"); await clickText(s, "Vào chơi"); await sleep(300);
t = await txt(s);
check(/chỉ gồm chữ cái/.test(t) && /4-20 chữ hoặc số/.test(t), "thiếu lỗi sai định dạng: " + t.slice(0, 260));

// Họ tên + MSSV hợp lệ, không biệt danh => vào được; tên hiển thị = họ tên
await setv(s, "#j-name", "Nguyễn  Thị Hoa"); await setv(s, "#j-sid", "dh2021 a07"); await setv(s, "#j-alias", "");
await clickText(s, "Vào chơi"); await s.waitForFunction(() => document.body.innerText.includes("Đã vào phòng"), { timeout: 8000 });
t = await txt(s);
check(/Nguyễn Thị Hoa/.test(t), "tên hiển thị phải là họ tên khi không có biệt danh: " + t.slice(0, 200));
check(!/DH2021A07/.test(t), "MSSV không nên hiện cho chính học sinh ở phòng chờ (chỉ giảng viên cần)");
await s.screenshot({ path: `${OUT}/ident-2-waiting.png` });

// Giảng viên thấy họ tên + MSSV
await sleep(1500);
let ht = await txt(host);
check(/Nguyễn Thị Hoa/.test(ht) && /DH2021A07/.test(ht), "giảng viên không thấy họ tên + MSSV: " + ht.slice(0, 300));
check(!!(await host.$('button[aria-label^="Loại Nguyễn Thị Hoa (DH2021A07)"]')), "nút loại phải ghi họ tên và MSSV");
await host.screenshot({ path: `${OUT}/ident-3-host-lobby.png` });

// Máy này nhớ lần trước ở phòng khác: lần sau tự điền sẵn
const ident = await s.evaluate(() => JSON.parse(localStorage.getItem("quiz:identity") || "null"));
check(ident && ident.name === "Nguyễn Thị Hoa" && ident.sid === "DH2021A07" && ident.alias === "", "chưa lưu họ tên/MSSV để lần sau điền sẵn: " + JSON.stringify(ident));
await s.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith("quiz:player:")) localStorage.removeItem(k); });
await s.goto(`${BASE}/p/${pin}`); await s.waitForSelector("#j-name");
check((await val(s, "#j-name")) === "Nguyễn Thị Hoa" && (await val(s, "#j-sid")) === "DH2021A07", "lần sau chưa tự điền họ tên/MSSV");

// Máy cũ đã thoát (trang đã đóng kết nối): vào lại bằng MSSV + họ tên là nhận lại đúng người cũ (đổi máy / mất trạng thái)
await clickText(s, "Vào chơi"); await s.waitForFunction(() => document.body.innerText.includes("Đã vào phòng"), { timeout: 8000 }).catch(() => check(false, "nhận lại người cũ bằng MSSV thất bại: "));
await sleep(1500);
const rows = await host.evaluate(() => [...document.querySelectorAll(".roster li")].map((x) => x.innerText));
check(rows.filter((r) => /DH2021A07/.test(r)).length === 1, "nhận lại người cũ không được tạo thêm người chơi mới: " + JSON.stringify(rows));

// Cùng MSSV đang online ở máy khác => báo rõ, không vào được
const c3 = await browser.createBrowserContext(); const s3 = await c3.newPage(); await s3.setViewport({ width: 390, height: 844 });
await s3.goto(`${BASE}/p/${pin}`); await s3.waitForSelector("#j-name");
await setv(s3, "#j-name", "Nguyễn Thị Hoa"); await setv(s3, "#j-sid", "dh2021a07");
await clickText(s3, "Vào chơi"); await sleep(1200);
t = await txt(s3);
check(/đang được dùng trên một thiết bị khác/.test(t), "thiếu thông báo MSSV đang online: " + t.slice(0, 260));

// Bạn khác trùng họ tên, không biệt danh => nhắc điền biệt danh; điền biệt danh => vào được
const c2 = await browser.createBrowserContext(); const s2 = await c2.newPage(); await s2.setViewport({ width: 390, height: 844 });
await s2.goto(`${BASE}/p/${pin}`); await s2.waitForSelector("#j-name");
await setv(s2, "#j-name", "Nguyễn Thị Hoa"); await setv(s2, "#j-sid", "DH2021A99");
await clickText(s2, "Vào chơi"); await sleep(1200);
t = await txt(s2);
check(/trùng họ tên.*biệt danh/.test(t), "thiếu nhắc điền biệt danh khi trùng họ tên: " + t.slice(0, 260));
await setv(s2, "#j-alias", "Hoa Hai"); await clickText(s2, "Vào chơi"); await s2.waitForFunction(() => document.body.innerText.includes("Đã vào phòng"), { timeout: 8000 });
t = await txt(s2); check(/Hoa Hai/.test(t), "biệt danh phải hiện làm tên hiển thị: " + t.slice(0, 200));
await sleep(1500); ht = await txt(host);
check(/Nguyễn Thị Hoa/.test(ht) && /Hoa Hai/.test(ht) && /DH2021A99/.test(ht), "giảng viên phải thấy họ tên thật kèm biệt danh: " + ht.slice(0, 400));

// Tải lại trang: vào lại bằng mã đã lưu, không phải nhập lại
await s2.reload(); await s2.waitForFunction(() => document.body.innerText.includes("Hoa Hai") && !document.querySelector("#j-name"), { timeout: 8000 }).catch(() => check(false, "tải lại trang không vào lại được"));

console.log("Lỗi trang:", errs.length ? errs : "không có");
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Không có vấn đề");
await browser.close(); process.exit(0);

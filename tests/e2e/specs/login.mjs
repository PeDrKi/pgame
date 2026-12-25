import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { goEditor } from "../lib/h.mjs";
const SP = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const b = await launchBrowser();
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const click = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const errs = [];
const p = await b.newPage(); await p.setViewport({ width: 900, height: 800 });
p.on("pageerror", (e) => errs.push(String(e)));
await p.goto(`${BASE}/host`); await p.evaluate(() => localStorage.clear()); await p.reload(); await sleep(500);
let t = await text(p); console.log("1) chưa đăng nhập:", t.slice(0, 120));
check(/Đăng nhập giảng viên/.test(t) && !/Đăng xuất/.test(t), "không hiện màn hình đăng nhập");
await p.screenshot({ path: `${SP}/shots/40-login.png` });

// Sai mã
await p.type('input[type="password"]', "sai-ma"); await p.keyboard.press("Enter"); await sleep(1800);
t = await text(p); console.log("2) sai mã:", t.slice(0, 140));
check(/Sai mã giảng viên/.test(t), "không báo sai mã");
check(!(await p.evaluate(() => Object.keys(localStorage).some((k) => k.includes("Session")))), "lưu phiên dù sai mã");

// Đúng mã (giảng viên 2)
await p.evaluate(() => { document.querySelector('input[type="password"]').value = ""; });
await p.click('input[type="password"]', { clickCount: 3 }); await p.keyboard.press("Backspace");
await p.type('input[type="password"]', "dev-secret-2"); await p.keyboard.press("Enter"); await sleep(1800);
t = await text(p); console.log("3) đăng nhập:", t.slice(0, 100));
check(/Đăng xuất/.test(t) && /Kho bộ đề/.test(t), "đăng nhập không vào được trang giảng viên");
const stored = await p.evaluate(() => ({ s: localStorage.getItem("quiz:hostSession"), k: localStorage.getItem("quiz:hostKey") }));
check(stored.s?.startsWith("v1.") && !stored.s.includes("dev-secret") && !stored.k, "trình duyệt không được giữ mã gốc");
console.log("   phiên lưu:", stored.s?.slice(0, 24) + "…", "| mã gốc:", stored.k);
// Lưu một đề để kiểm tra dữ liệu thuộc về giảng viên 2
await goEditor(p); await p.type('input[type="text"]', "Đề của GV2 qua đăng nhập"); await click(p, "Dùng đề mẫu"); await click(p, "Lưu vào kho"); await sleep(1200);
check(/Đã lưu vào kho/.test(await text(p)), "phiên không dùng được cho API (lưu đề)");

// Tải lại trang: vẫn đăng nhập, không phải nhập lại
await p.reload(); await sleep(1500);
t = await text(p); console.log("4) sau khi tải lại:", t.slice(0, 80));
check(/Đăng xuất/.test(t) && !/Đăng nhập giảng viên/.test(t), "tải lại trang bị bắt đăng nhập lại");
// Kho đề giảng viên 2 thấy đề của mình
await click(p, "Kho bộ đề"); await sleep(900);
check(/Đề của GV2 qua đăng nhập/.test(await text(p)), "kho đề không hiện đề đã lưu");

// Đóng và mở lại (tab mới cùng trình duyệt)
const p2 = await b.newPage(); await p2.goto(`${BASE}/host`); await sleep(1200);
check(/Đăng xuất/.test(await text(p2)), "mở tab mới bị bắt đăng nhập lại"); await p2.close();

// Rớt mạng khi mở trang: vẫn vào (không bị đăng xuất oan)
const cdp = await p.createCDPSession(); await cdp.send("Network.enable");
await p.evaluate(() => 0);
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 3000, downloadThroughput: 20 * 1024, uploadThroughput: 20 * 1024 });
await p.reload({ timeout: 60000 }); await sleep(10000);
t = await text(p); console.log("5) mạng rất chậm khi mở trang:", t.slice(0, 80));
check(/Đăng xuất/.test(t), "mạng chậm làm bị đăng xuất oan");
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

// Đăng xuất
p.on("dialog", (d) => d.accept());
await click(p, "Đăng xuất"); await sleep(800);
t = await text(p); console.log("6) đăng xuất:", t.slice(0, 60));
check(/Đăng nhập giảng viên/.test(t), "đăng xuất không về màn hình đăng nhập");
check(await p.evaluate(() => !localStorage.getItem("quiz:hostSession") && !localStorage.getItem("quiz:hostPin")), "đăng xuất chưa xóa phiên");
await p.reload(); await sleep(800);
check(/Đăng nhập giảng viên/.test(await text(p)), "sau đăng xuất tải lại vẫn vào được");

// Phiên giả / hết hạn -> về màn hình đăng nhập kèm thông báo
await p.evaluate(() => localStorage.setItem("quiz:hostSession", "v1.teacher.9999999999.AAAA")); await p.reload(); await sleep(1500);
t = await text(p); console.log("7) phiên giả:", t.slice(0, 120));
check(/Đăng nhập giảng viên/.test(t) && !/Đăng xuất/.test(t), "phiên giả vẫn vào được");

// Chuyển đổi mã cũ đã lưu (bản trước lưu thẳng mã) sang phiên
await p.evaluate(() => { localStorage.clear(); localStorage.setItem("quiz:hostKey", "dev-secret"); }); await p.reload(); await sleep(2000);
t = await text(p); console.log("8) mã cũ trong trình duyệt:", t.slice(0, 60));
check(/Đăng xuất/.test(t), "không tự chuyển mã cũ sang phiên");
check(await p.evaluate(() => !localStorage.getItem("quiz:hostKey") && !!localStorage.getItem("quiz:hostSession")), "mã cũ chưa bị xóa sau khi chuyển");

// Nhập sai quá nhiều lần: màn hình đăng nhập báo tạm khóa (dùng địa chỉ giả riêng để không khóa các kịch bản khác)
await p.setExtraHTTPHeaders({ "cf-connecting-ip": "203.0.113.77" });
await p.evaluate(() => localStorage.clear()); await p.reload(); await sleep(600);
for (let i = 0; i < 8; i++) await p.evaluate(() => fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: "sai-ma" }) }).then((r) => r.status));
await p.type('input[type="password"]', "dev-secret"); await p.keyboard.press("Enter"); await sleep(1500);
t = await text(p); console.log("9) bị khóa:", t.slice(0, 160));
check(/tạm khóa.*thử lại sau 15 phút/.test(t), "không báo tạm khóa khi nhập sai quá nhiều lần");
check(!/Đăng xuất/.test(t), "đang khóa mà vẫn vào được");
await p.setExtraHTTPHeaders({});

console.log("Lỗi trang:", errs.length ? errs : "không có");
console.log("Vấn đề:", problems.length ? problems : "không có");
await b.close(); process.exit(0);

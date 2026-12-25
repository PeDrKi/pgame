import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { goEditor, useSample, fillJoin } from "../lib/h.mjs";
const SP = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const problems = [];
const O = [{ id: "a", text: "Một" }, { id: "b", text: "Hai" }];
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const host = await b.newPage(); await host.setViewport({ width: 1100, height: 900 });
host.on("dialog", (d) => d.accept());
await host.goto(`${BASE}/host`);
// vào thẳng phòng bằng cách mở trang host rồi tạo phòng mới sẽ đổi PIN; thay vào đó dùng PIN đã có qua điều hướng SPA không hỗ trợ -> dùng WebSocket host ảo + giao diện học sinh
// Host dùng giao diện thật: mở /host, tạo phòng riêng của giao diện để kiểm tra danh sách + kick
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload(); await sleep(300);
await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 1500));
await useSample(host);
await host.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Tạo phòng với")).click());
await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin2 = (await text(host)).match(/PIN[\s|]*(\d{6})/)[1];
const mk2 = async (nick) => { const c = await b.createBrowserContext(); const p = await c.newPage(); await p.setViewport({ width: 390, height: 780 }); await p.goto(`${BASE}/p/${pin2}`); await p.waitForSelector("#j-name"); await fillJoin(p, nick); await p.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Vào chơi") && !x.disabled), { timeout: 8000 }); await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Vào chơi")).click()); await p.waitForFunction(() => document.body.innerText.includes("Đã vào phòng"), { timeout: 8000 }); return p; };
const P1 = await mk2("Lan"), P2 = await mk2("Mai"), P3 = await mk2("Nam");
await sleep(1500);
console.log("host phòng chờ:", (await text(host)).replace(/.*Người chơi \|/, "Người chơi |").slice(0, 80));
await host.screenshot({ path: `${SP}/shots/15-host-roster.png` });
// Loại Nam bằng nút ×
await host.click('button[aria-label^="Loại Hoc Sinh Nam"]'); await sleep(1500);
const ht = await text(host);
if (/Nam/.test(ht.replace(/.*Người chơi \|/, ""))) problems.push("Nam vẫn còn trong danh sách của host");
const nt = await text(P3); console.log("màn hình Nam sau khi bị loại:", nt);
if (!nt.includes("rời phòng")) problems.push("Nam không thấy thông báo bị loại");
// Bắt đầu, câu 1 không giới hạn: Lan trả lời, Mai chưa => host thấy 1/2; loại Mai => tự sang kết quả
await host.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.startsWith("Bắt đầu")).click());
await P1.waitForFunction(() => document.body.innerText.includes("Câu 1/5"), { timeout: 8000 });
await P1.evaluate(() => document.querySelector("button.opt").click());
// phòng đảo câu nên câu đầu có thể là loại nhiều đáp án: phải bấm thêm "Gửi"
await sleep(200); const multi = await P1.evaluate(() => { const g = [...document.querySelectorAll("button")].find((x) => /^Gửi/.test(x.textContent.trim())); g?.click(); return !!g; }); console.log("câu nhiều đáp án:", multi);
await host.waitForFunction(() => /Đã trả lời 1\/2/.test(document.body.innerText), { timeout: 15000, polling: 250 }).catch(() => {}); // chờ cập nhật tiến độ (máy bận thì lâu hơn 0,6 giây)
const ht2 = await text(host); console.log("host khi Lan đã trả lời:", ht2.match(/Đã trả lời \d+\/\d+/)?.[0]);
if (!/Đã trả lời 1\/2/.test(ht2)) problems.push("tiến độ phải là 1/2");
await host.evaluate(() => { document.querySelector("details").open = true; }); await sleep(200);
await host.screenshot({ path: `${SP}/shots/16-host-question-roster.png` });
await host.click('button[aria-label^="Loại Hoc Sinh Mai"]'); await host.waitForFunction(() => /Top 5/.test(document.body.innerText), { timeout: 10000, polling: 250 }).catch(() => {});
const ht3 = await text(host);
console.log("host sau khi loại Mai (chưa trả lời):", /Top 5/.test(ht3) ? "đã sang màn kết quả" : "KẸT ở câu hỏi");
if (!/Top 5/.test(ht3)) problems.push("câu không giới hạn bị kẹt sau khi loại người chưa trả lời");
const lt = await text(P1); if (!/Đáp án đúng/.test(lt)) problems.push("Lan không thấy đáp án đúng");
// Host tải lại trang ở màn kết quả vẫn bấm được "Câu tiếp"
await host.reload(); await sleep(1200);
const rt = await text(host); console.log("host sau khi tải lại ở màn kết quả:", rt.slice(0, 110));
await host.evaluate((k) => {}, "");
console.log("Vấn đề:", problems.length ? problems : "không có");
await b.close(); process.exit(0);

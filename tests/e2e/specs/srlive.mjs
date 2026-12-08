// Thông báo cho trình đọc màn hình (vùng aria-live) khi chơi: sang câu mới, còn 10 giây, còn 5 giây, hết giờ, kết quả, kết thúc — cho cả học sinh và giảng viên.
import { BASE, launchBrowser } from "../lib/env.mjs";
import { goEditor, fillJoin } from "../lib/h.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const txt = (p) => p.evaluate(() => document.body.innerText);
const clickBtn = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button, a")].find((x) => x.textContent.trim().startsWith(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
// Ghi lại mọi nội dung vùng thông báo (mỗi lần đổi một mục) để kiểm tra thứ tự và nội dung
const watch = (p) => p.evaluate(() => {
  window.__live = [];
  const el = document.querySelector('[data-testid="sr-live"]'); if (!el) return false;
  const push = () => { const t = el.textContent.replace(/ /g, "").trim(); if (t && window.__live[window.__live.length - 1] !== t) window.__live.push(t); };
  push(); new MutationObserver(push).observe(el, { childList: true, characterData: true, subtree: true });
  return true;
});
const hist = (p) => p.evaluate(() => window.__live.slice());
const has = (h, re) => h.some((x) => re.test(x));
const idx = (h, re) => h.findIndex((x) => re.test(x));

const CSV = "type,prompt,a,b,c,d,correct,time,points,explanation\nsingle,Thủ đô của Việt Nam là gì?,Huế,Hà Nội,Đà Nẵng,,b,15,100,\nsingle,Hai cộng hai bằng mấy?,3,4,5,,b,20,100,\n";
// Trang học sinh mở sau khi giảng viên đã thao tác bằng chuột/bàn phím xong: Chrome không nhận được sự kiện nhập liệu của trang đang ở nền
const host = await b.newPage(); await host.setViewport({ width: 1000, height: 900 }); host.on("pageerror", (e) => errs.push(String(e)));
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload();
await host.waitForSelector('input[type="password"]'); await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
await goEditor(host); await clickBtn(host, "Bảng / CSV"); await sleep(250);
await host.$eval('textarea[aria-label="Nội dung đề"]', (el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); }, CSV); await sleep(400);
await clickBtn(host, "Chỉ tạo phòng"); await sleep(1200);
// mặc định phòng đảo thứ tự câu hỏi: tắt đi để câu 1 luôn là câu đầu của đề
await host.evaluate(() => { const l = [...document.querySelectorAll("label.check")].find((x) => /Đảo thứ tự câu hỏi/.test(x.textContent)); const i = l?.querySelector("input"); if (i?.checked) i.click(); });
await sleep(200);
check(await host.evaluate(() => ![...document.querySelectorAll("label.check")].find((x) => /Đảo thứ tự câu hỏi/.test(x.textContent))?.querySelector("input")?.checked), "không tắt được tùy chọn đảo thứ tự câu hỏi");
await clickBtn(host, "Tạo phòng với"); await sleep(800);
await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin = (await txt(host)).match(/PIN[\s\n]*(\d{6})/)[1];
const stu = await b.newPage(); await stu.setViewport({ width: 1000, height: 900 }); stu.on("pageerror", (e) => errs.push(String(e)));
await stu.goto(`${BASE}/p/${pin}`); await stu.waitForSelector("#j-name"); await fillJoin(stu, "An"); await clickBtn(stu, "Vào chơi"); await stu.waitForSelector(".wait", { timeout: 8000 });
const ctx2 = await (b.createBrowserContext ? b.createBrowserContext() : b.createIncognitoBrowserContext()); // ngữ cảnh riêng: không dùng chung localStorage/phiên với học sinh thứ nhất
const stu2 = await ctx2.newPage(); await stu2.setViewport({ width: 1000, height: 900 });
await stu2.goto(`${BASE}/p/${pin}`); await stu2.waitForSelector("#j-name"); await fillJoin(stu2, "Bình"); await clickBtn(stu2, "Vào chơi"); await stu2.waitForSelector(".wait", { timeout: 8000 });
await sleep(1200);
check(await watch(host), "giảng viên: không có vùng thông báo (data-testid=sr-live)");
check(await watch(stu), "học sinh: không có vùng thông báo (data-testid=sr-live)");
for (const [n, p] of [["giảng viên", host], ["học sinh", stu]]) {
  const info = await p.$$eval('[data-testid="sr-live"]', (a) => a.map((e) => ({ role: e.getAttribute("role"), live: e.getAttribute("aria-live"), atomic: e.getAttribute("aria-atomic"), w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height })));
  check(info.length === 1, `${n}: phải có đúng một vùng thông báo, có ${info.length}`);
  check(info[0] && info[0].role === "status" && info[0].live === "polite" && info[0].atomic === "true", `${n}: vùng thông báo thiếu role=status/aria-live=polite/aria-atomic: ${JSON.stringify(info[0])}`);
  check(info[0] && info[0].w <= 2 && info[0].h <= 2, `${n}: vùng thông báo phải ẩn khỏi màn hình (sr-only)`);
}

// ── Câu 1 (15 giây): học sinh không trả lời
await clickBtn(host, "Bắt đầu"); await stu.waitForSelector("button.opt", { timeout: 8000 }); await sleep(800);
let hs = await hist(stu), hh = await hist(host);
// mỗi học sinh có thứ tự phương án riêng (đảo): đọc đúng theo thứ tự đang hiện, nên chỉ kiểm tra đủ ba phương án mà không ép thứ tự
check(has(hs, /Câu 1 trên 2\. Thời gian 15 giây\. Thủ đô của Việt Nam là gì\?/) && ["Huế", "Hà Nội", "Đà Nẵng"].every((o) => has(hs, new RegExp(`Phương án [ABC]: ${o}\\.`))), "học sinh: thiếu thông báo câu 1 đầy đủ (số câu, thời gian, đề, phương án): " + JSON.stringify(hs));
const shown = await stu.$$eval("button.opt", (a) => a.map((x) => x.innerText.replace(/\s+/g, " ").trim()));
check(shown.length === 3 && hs[0] && hs[0].indexOf(shown[0].replace(/^[A-D]\s*/, "")) < hs[0].indexOf(shown[2].replace(/^[A-D]\s*/, "")), "thứ tự phương án đọc phải khớp thứ tự đang hiện: " + JSON.stringify(shown));
check(has(hh, /Câu 1 trên 2.*Thời gian 15 giây/), "giảng viên: thiếu thông báo sang câu 1: " + JSON.stringify(hh));
// đồng hồ hiển thị vẫn không đọc từng giây
check(await stu.$eval(".timer", (e) => e.getAttribute("aria-live") === "off"), "đồng hồ phải giữ aria-live=off (không đọc từng giây)");
await sleep(16500); // đủ 15 giây + chốt câu
hs = await hist(stu); hh = await hist(host);
for (const [n, h] of [["học sinh", hs], ["giảng viên", hh]]) {
  const a = idx(h, /^Còn 10 giây$/), c = idx(h, /^Còn 5 giây$/), d = idx(h, /^Hết giờ$/);
  check(a >= 0 && c > a && d > c, `${n}: thiếu hoặc sai thứ tự "Còn 10 giây" → "Còn 5 giây" → "Hết giờ": ` + JSON.stringify(h.map((x) => x.slice(0, 30))));
  check(h.filter((x) => /^Còn 10 giây$/.test(x)).length === 1, `${n}: "Còn 10 giây" bị đọc nhiều lần`);
}
if (!/Hạng|Đáp án đúng/.test(await txt(stu))) { await clickBtn(host, "Kết thúc câu"); await sleep(1500); }
await sleep(800);
hs = await hist(stu); hh = await hist(host);
check(has(hs, /^Kết quả câu 1: Hết giờ\. 0 điểm\. Đáp án đúng: [ABC], Hà Nội\./), "học sinh: thiếu thông báo kết quả câu 1: " + JSON.stringify(hs.slice(-2)));
check(has(hh, /^Đã hiện đáp án câu 1\. Đáp án đúng: B, Hà Nội\./), "giảng viên: thiếu thông báo hiện đáp án: " + JSON.stringify(hh.slice(-2)));

// ── Câu 2 (20 giây): học sinh trả lời đúng ngay → không nhắc giờ nữa; giảng viên vẫn được nhắc
await clickBtn(host, "Câu tiếp"); await stu.waitForFunction(() => /Câu 2\/2/.test(document.body.innerText), { timeout: 8000 }); await sleep(600);
hs = await hist(stu);
check(has(hs, /Câu 2 trên 2\. .*Hai cộng hai bằng mấy\?/), "học sinh: thiếu thông báo sang câu 2: " + JSON.stringify(hs.slice(-1)));
const before = hs.length;
await stu.evaluate(() => [...document.querySelectorAll("button.opt")].find((x) => /\b4\b/.test(x.innerText)).click()); // đáp án đúng "4" (thứ tự phương án của mỗi học sinh bị đảo) await sleep(1200);
// trang giảng viên đang ở nền nên Chrome làm chậm hiệu ứng: chờ thông báo xuất hiện thay vì ngủ cố định
await host.waitForFunction(() => window.__live.some((x) => /^Một nửa lớp/.test(x)), { timeout: 8000, polling: 200 }).catch(() => {});
await sleep(300);
hh = await hist(host);
console.log("host sau khi học sinh trả lời:", (await txt(host)).match(/Đã trả lời \d+\/\d+/)?.[0], "| học sinh:", (await txt(stu)).replace(/\s+/g, " ").slice(0, 160));
check(has(hh, /^Một nửa lớp đã trả lời: 1 trên 2\.$/), "giảng viên: thiếu thông báo một nửa lớp đã trả lời: " + JSON.stringify(hh.slice(-2)));
check(!(await host.$eval(".card", (e) => !!e.closest("[aria-live]")).catch(() => false)), "thẻ tiến độ trả lời không được là vùng aria-live (ồn khi lớp đông)");
await sleep(11000);
hs = await hist(stu); hh = await hist(host);
check(!hs.slice(before).some((x) => /^Còn |^Hết giờ/.test(x)), "học sinh đã trả lời rồi thì không được nhắc giờ: " + JSON.stringify(hs.slice(before)));
check(has(hh.slice(hh.length - 4), /^Còn 10 giây$/), "giảng viên vẫn phải được nhắc còn 10 giây ở câu 2: " + JSON.stringify(hh.slice(-3)));
await clickBtn(host, "Kết thúc câu"); await sleep(1500);
hs = await hist(stu);
check(has(hs, /^Kết quả câu 2: Đúng! \d+ điểm\. Đáp án đúng: [ABC], 4\. Hạng 1\./), "học sinh: thiếu thông báo kết quả câu 2: " + JSON.stringify(hs.slice(-1)));

// ── Kết thúc
await clickBtn(host, "Xem kết quả"); await sleep(2000);
hs = await hist(stu); hh = await hist(host);
check(has(hs, /^Kết thúc\. Bạn xếp hạng 1 với \d+ điểm\.$/), "học sinh: thiếu thông báo kết thúc: " + JSON.stringify(hs.slice(-1)));
check(has(hh, /^Kết thúc\. Hạng nhất: An, \d+ điểm\.$/), "giảng viên: thiếu thông báo kết thúc: " + JSON.stringify(hh.slice(-1)));

console.log("Lỗi trang:", errs.length ? errs : "không có");
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Không có vấn đề");
await b.close(); process.exit(0);

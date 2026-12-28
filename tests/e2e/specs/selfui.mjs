import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { goEditor, fillJoin } from "../lib/h.mjs";
const SP = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const b = await launchBrowser();
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const click = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const errs = [];
const host = await b.newPage(); await host.setViewport({ width: 1100, height: 1100 });
host.on("pageerror", (e) => errs.push("host: " + e)); 
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload(); await sleep(400);
await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 1500));
// Đề mẫu nhưng nới giờ mỗi câu lên 300 giây: thứ tự câu ngẫu nhiên, câu 10 giây mà rơi vào Bình thì có thể hết giờ trước bước kết thúc và làm sai số câu đã xong
await goEditor(host); await click(host, "Dùng đề mẫu"); await sleep(300);
await host.$eval('textarea[aria-label="Nội dung đề"]', (el) => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(el, el.value.replace(/,([a-d|]+),(10|15|20),/g, ",$1,300,")); el.dispatchEvent(new Event("input", { bubbles: true })); });
await sleep(300); check((await host.$eval('textarea[aria-label="Nội dung đề"]', (el) => el.value.match(/,300,/g)?.length)) === 4, "phải nới được giờ cho 4 câu của đề mẫu");
await click(host, "Chỉ tạo phòng"); await sleep(500);
await host.evaluate(() => [...document.querySelectorAll('input[type="radio"]')][1].click()); await sleep(200);
await host.screenshot({ path: `${SP}/shots/30-mode.png` });
await click(host, "Tạo phòng với"); await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin = (await text(host)).match(/PIN[\s|]*(\d{6})/)[1];
console.log("1) phòng", pin, "| nút bắt đầu:", await host.evaluate(() => [...document.querySelectorAll("button")].map((x) => x.textContent.trim()).filter((x) => x.startsWith("Bắt đầu"))));


async function student(nick) {
  const ctx = await b.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport({ width: 390, height: 800 });
  p.on("pageerror", (e) => errs.push(nick + ": " + e));
  await p.goto(`${BASE}/p/${pin}`); await p.waitForSelector("#j-name");
  await fillJoin(p, nick); await click(p, "Vào chơi"); await sleep(1200);
  return p;
}
const A = await student("An"), B = await student("Bình");
await host.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Bắt đầu làm bài") && !x.disabled), { timeout: 8000 });
await click(host, "Bắt đầu làm bài"); await sleep(1500);
console.log("2) HS An sau khi bắt đầu:", (await text(A)).slice(0, 120));
check(/Câu 1\//.test(await text(A)) && /Câu 1\//.test(await text(B)), "học sinh không nhận câu 1 khi bắt đầu");

// An luôn trả lời đúng, Bình luôn sai để thứ hạng không phụ thuộc may rủi (single: bấm phương án; multi: chọn rồi Gửi)
const RIGHT = ["Hà Nội", "Đúng", "Sao Thủy", "2", "7", "14"];
const answer = async (p) => {
  const multi = await p.evaluate(() => [...document.querySelectorAll("button")].some((x) => x.textContent.trim() === "Gửi"));
  await p.evaluate((right, ok, multi) => { const o = [...document.querySelectorAll("button.opt")].filter((x) => right.some((r) => x.innerText.trim().split(/\s*\n\s*/).pop() === r) === ok); (multi && ok ? o : o.slice(0, 1)).forEach((x) => x.click()); }, RIGHT, p === A, multi);
  if (multi) { await sleep(200); await click(p, "Gửi"); }
};
await answer(A); await sleep(1200);
let t = await text(A); console.log("3) An sau khi trả lời câu 1:", t.slice(0, 260));
check(/Đáp án đúng/.test(t) && /Câu tiếp/.test(t), "không thấy đáp án đúng + nút Câu tiếp ngay sau khi trả lời");
check(!/Chờ câu tiếp theo/.test(t), "vẫn hiện 'Chờ câu tiếp theo' ở chế độ tự làm");
await A.screenshot({ path: `${SP}/shots/31-self-feedback.png` });

// An làm hết đề
for (let i = 0; i < 16; i++) {
  t = await text(A);
  if (/Bạn đã làm xong/.test(t)) break;
  if (/Câu tiếp|Xem kết quả/.test(t) && /Đáp án đúng/.test(t)) { await click(A, "Câu tiếp") || await click(A, "Xem kết quả"); await sleep(900); continue; }
  await answer(A); await sleep(1000);
}
t = await text(A); console.log("4) An làm xong:", t.slice(0, 200));
check(/Bạn đã làm xong/.test(t) && /Đúng 5\/5 câu/.test(t), "An không thấy màn hoàn thành với 5/5 câu đúng");
await A.screenshot({ path: `${SP}/shots/32-self-done.png` });

// Bình: trả lời câu 1, rồi mất mạng đúng lúc bấm Câu tiếp
await answer(B); await sleep(1200);
const cdp = await B.createCDPSession(); await cdp.send("Network.enable");
await cdp.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
await B.evaluate(() => window.dispatchEvent(new Event("offline"))); await sleep(300);
await click(B, "Câu tiếp"); await sleep(1500);
t = await text(B); console.log("5) Bình bấm Câu tiếp khi offline:", t.slice(0, 200));
check(/Đang chuyển|Mất kết nối/.test(t), "không báo trạng thái chờ khi offline");
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
await B.evaluate(() => window.dispatchEvent(new Event("online"))); await sleep(7000);
t = await text(B); console.log("6) Bình sau khi có mạng:", t.slice(0, 160));
check(/Câu 2\//.test(t), "Bình không sang được câu 2 sau khi có mạng lại");

// Bảng theo dõi của giảng viên
await sleep(1200);
t = await text(host); console.log("7) Bảng giảng viên:", t.slice(0, 520));
check(/1\/2\s*\|?\s*đã hoàn thành/.test(t.replace(/\|/g, "")) || /1\/2/.test(t), "bảng không ghi 1/2 đã hoàn thành");
check(/An/.test(t) && /Bình/.test(t) && /Hoàn thành/.test(t) && /Đang làm câu 2/.test(t), "bảng thiếu trạng thái từng học sinh");
await host.screenshot({ path: `${SP}/shots/33-dashboard.png`, fullPage: true });

// Bật/tắt thống kê từng câu
check(/Theo từng câu/.test(await text(host)) && /chưa ai làm|đúng \(/.test(await text(host)), "mặc định phải hiện thống kê từng câu");
await click(host, "Ẩn thống kê từng câu"); await sleep(400);
t = await text(host);
check(/Đang ẩn thống kê từng câu/.test(t) && !/chưa ai làm/.test(t) && /Họ tên/i.test(t), "ẩn xong phải thấy dòng báo đang ẩn, bảng học sinh vẫn còn: " + t.slice(0, 80));
check(await host.evaluate(() => document.querySelector('button[aria-controls="perq-body"]')?.getAttribute("aria-expanded") === "false"), "nút phải có aria-expanded=false khi đang ẩn");
check(await host.evaluate(() => localStorage.getItem("pgame.dash.perq") === "0"), "lựa chọn ẩn phải được nhớ trong trình duyệt");
await click(host, "Hiện thống kê từng câu"); await sleep(400);
check(!/Đang ẩn thống kê từng câu/.test(await text(host)) && /Theo từng câu/.test(await text(host)), "bấm Hiện phải hiện lại thống kê");

// Chỉ hiện top 5: thanh ngang khi còn thống kê từng câu, cột dọc khi đang ẩn, nhớ sau khi tải lại
const top = () => host.evaluate(() => { const r = (e) => { const x = e.getBoundingClientRect(); return { w: x.width, h: x.height }; }; return { cls: document.querySelector(".top5")?.className ?? "", names: [...document.querySelectorAll(".top5 .t5-nm")].map((x) => x.textContent), bars: [...document.querySelectorAll(".top5 .t5-plot i")].map(r), table: !!document.querySelector(".dash-table") }; });
await click(host, "Chỉ hiện top 5"); await sleep(900);
let tp = await top(); console.log("   top 5 (đang hiện từng câu):", JSON.stringify(tp));
check(/across/.test(tp.cls) && !tp.table && tp.names.length === 2 && /An/.test(tp.names[0]) && tp.bars[0].w > tp.bars[0].h, "đang hiện từng câu thì top 5 phải là thanh ngang, thay cho bảng, An đứng đầu");
await host.screenshot({ path: `${SP}/shots/34-top5-ngang.png`, fullPage: true });
await click(host, "Ẩn thống kê từng câu"); await sleep(900);
tp = await top(); console.log("   top 5 (đang ẩn từng câu):", JSON.stringify(tp));
check(/upright/.test(tp.cls) && tp.bars[0].h > tp.bars[0].w && tp.bars[0].h > tp.bars[1].h, "đang ẩn từng câu thì top 5 phải là cột dọc, điểm cao hơn thì cột cao hơn");
await host.screenshot({ path: `${SP}/shots/35-top5-doc.png`, fullPage: true });
await host.reload(); await host.waitForSelector(".top5", { timeout: 8000 });
check(/upright/.test((await top()).cls), "tải lại trang phải giữ lựa chọn top 5 và ẩn từng câu");
await click(host, "Hiện cả lớp"); await click(host, "Hiện thống kê từng câu"); await sleep(400);
tp = await top(); check(tp.table && !tp.cls, "bấm Hiện cả lớp phải có lại bảng đầy đủ");

// Kết thúc
let endMsg = ""; host.on("dialog", (d) => { endMsg = d.message(); d.accept(); });
await click(host, "Kết thúc buổi"); await sleep(2500);
console.log("   hộp xác nhận:", endMsg);
check(/Còn 1\/2 học sinh chưa làm xong/.test(endMsg) && /Bình.*xong 1\/5/.test(endMsg) && !/Sinh An/.test(endMsg), "hộp xác nhận phải nêu Bình còn đang làm: " + endMsg);
const tA = await text(A); const tB = await text(B);
console.log("8) kết quả cuối An:", tA.slice(0, 120), "| Bình:", tB.slice(0, 120));
check(/Kết thúc/.test(tA) && /Hạng \d/.test(tA), "An không thấy kết quả cuối kèm hạng");
check(/Kết thúc/.test(tB) && /Hạng \d/.test(tB), "Bình (đang làm dở) không thấy kết quả cuối kèm hạng");
console.log("Lỗi trang:", errs.length ? errs : "không có");
console.log("Vấn đề:", problems.length ? problems : "không có");
await b.close(); process.exit(0);

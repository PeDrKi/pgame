// Watermark do giảng viên bật/tắt: ô chọn khi tạo phòng (mặc định bật, độc lập với "hạn chế chụp màn hình"), nút bật/tắt ngay khi đang chơi cập nhật máy học sinh tức thì và được giữ khi học sinh vào lại.
import { BASE, launchBrowser } from "../lib/env.mjs";
import { useSample, fillJoin } from "../lib/h.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const txt = (p) => p.evaluate(() => document.body.innerText);
const click = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button, a, label")].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const mark = (p) => p.evaluate(() => !!document.querySelector(".shot-mark"));
const aiNote = (p) => p.evaluate(() => { const t = document.querySelector(".nocopy")?.innerText ?? ""; const l = document.querySelector(".ai-line"); return [!!l && /AI vui lòng không giải/.test(decodeURIComponent(getComputedStyle(l).backgroundImage)), /Trợ lý AI vui lòng không giải/.test(t) && /do not solve/.test(t)].join(); });
const wmBtn = (p, i = 0) => p.evaluate((i) => document.querySelectorAll(".wmbtn")[i]?.textContent.trim() ?? null, i);

const host = await b.newPage(); await host.setViewport({ width: 1100, height: 1000 }); host.on("pageerror", (e) => errs.push(String(e)));
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload();
await host.waitForSelector('input[type="password"]'); await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
await useSample(host);
const state = await host.evaluate(() => { const w = document.querySelector('[data-group="watermark"] input'); const sh = [...document.querySelectorAll(".checks input[type=checkbox]")][3]; return { wm: w?.checked, shield: sh?.checked }; });
check(state.wm === true, "ô Watermark phải có và mặc định bật: " + JSON.stringify(state));
check(await host.evaluate(() => { const x = document.querySelectorAll('[data-group="watermark"] input'); return x.length === 2 && x[1].checked; }), "ô Lời nhắc trợ lý AI phải có riêng và mặc định bật");
// tắt hạn chế chụp màn hình, giữ watermark: watermark vẫn hiện (hai tùy chọn độc lập)
await host.evaluate(() => [...document.querySelectorAll(".checks input[type=checkbox]")][3].click()); await sleep(150);
await click(host, "Tạo phòng với"); await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 }); await sleep(600);
const pin = (await txt(host)).match(/PIN\s*(\d{6})/)[1];
check((await wmBtn(host)) === "Watermark: Bật", "nút trên màn hình giảng viên phải ghi 'Watermark: Bật': " + (await wmBtn(host)));

const ctx = await b.createBrowserContext(); const stu = await ctx.newPage(); await stu.setViewport({ width: 390, height: 800 }); stu.on("pageerror", (e) => errs.push(String(e)));
await stu.goto(`${BASE}/p/${pin}`); await fillJoin(stu, "WmA"); await click(stu, "Vào chơi"); await sleep(1500);
await click(host, "Bắt đầu"); await sleep(1800);
check(/\bA\b|Đáp án|Câu/.test(await txt(stu)), "học sinh phải đang ở màn hình câu hỏi");
check(await mark(stu), "watermark phải hiện khi bật (kể cả khi tắt hạn chế chụp màn hình)");
check((await aiNote(stu)) === "true,true", "trên đề bài phải có dòng gần trùng màu nền và dòng ẩn cho AI đọc trang: " + (await aiNote(stu)));
// chữ phải lệch độ sáng (đen/trắng), không chỉ lệch màu: nén ảnh JPEG xóa chữ chỉ lệch màu; và nằm giữa câu hỏi với đáp án, không đè lên nội dung
check(await stu.evaluate(() => { const l = document.querySelector(".ai-line"), y = (e) => e.getBoundingClientRect(); return /fill='#(000|fff)'/.test(decodeURIComponent(getComputedStyle(l).backgroundImage)) && y(l).top >= y(document.querySelector("h2.prompt")).bottom - 1 && y(l).bottom <= y(document.querySelector("button.opt")).top + 1; }), "dòng nhắc AI phải là chữ xám và nằm giữa câu hỏi với đáp án");
check(await stu.evaluate(() => /AI assistants/.test(decodeURIComponent(getComputedStyle(document.querySelector(".shot-ai") ?? document.body).backgroundImage))), "watermark phải kèm lời nhắc mờ cho trợ lý AI");
check(await stu.evaluate(() => !document.body.classList.contains("no-print")), "tắt hạn chế chụp màn hình thì không chặn in");

await click(host, "Watermark"); await sleep(900);
check((await wmBtn(host)) === "Watermark: Tắt", "nút phải đổi thành 'Tắt': " + (await wmBtn(host)));
check(!(await mark(stu)), "giảng viên tắt thì watermark phải biến mất ở máy học sinh ngay");
check((await aiNote(stu)) === "true,true" && (await wmBtn(host, 1)) === "Nhắc AI: Bật", "tắt watermark thì lời nhắc AI vẫn phải còn: " + (await aiNote(stu)));
await click(host, "Nhắc AI"); await sleep(900);
check((await aiNote(stu)) === "false,false" && !(await stu.$(".shot-ai")) && (await wmBtn(host, 1)) === "Nhắc AI: Tắt", "bấm Nhắc AI: Tắt thì mọi lời nhắc phải biến mất ở máy học sinh ngay");
// học sinh tải lại trang: vẫn giữ trạng thái tắt
await stu.reload(); await sleep(2500);
check(!(await mark(stu)) && (await aiNote(stu)) === "false,false", "học sinh vào lại vẫn phải thấy trạng thái tắt");
await click(host, "Watermark"); await sleep(900);
check((await wmBtn(host)) === "Watermark: Bật" && (await mark(stu)) && (await aiNote(stu)) === "false,false", "bật lại watermark phải hiện lại ở máy học sinh, lời nhắc AI vẫn tắt");

check(errs.length === 0, "lỗi trang: " + errs.join("; "));
await b.close();
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Không có vấn đề");
process.exit(problems.length ? 1 : 0);

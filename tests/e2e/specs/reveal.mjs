import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { useSample, fillJoin } from "../lib/h.mjs";
const SP = process.argv[2]; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const b = await launchBrowser();
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const click = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const errs = [];
async function round(mode, label) {
  const host = await b.newPage(); await host.setViewport({ width: 1100, height: 1300 }); host.on("pageerror", (e) => errs.push(String(e))); host.on("dialog", (d) => d.accept());
  await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload(); await sleep(400);
  await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
  await useSample(host);
  await host.evaluate(() => [...document.querySelectorAll('input[type="radio"][name="mode"]')][1].click()); await sleep(300);
  check(!!(await host.$('input[name="reveal"]')), "không thấy tùy chọn hiển thị đáp án");
  await host.evaluate((m) => { const r = [...document.querySelectorAll('input[name="reveal"]')]; r[m].click(); }, mode); await sleep(200);
  if (mode === 1) await host.screenshot({ path: `${SP}/shots/70-reveal-setting.png` });
  await click(host, "Tạo phòng với"); await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
  const pin = (await text(host)).match(/PIN[\s|]*(\d{6})/)[1];
  if (mode > 0) { await sleep(500); check(/Đáp án đúng:/.test(await text(host)), `[${label}] giảng viên không thấy dòng nhắc tùy chọn`); }
  const A = await (await b.createBrowserContext()).newPage(); await A.setViewport({ width: 390, height: 900 }); A.on("pageerror", (e) => errs.push(label + ": " + e));
  await A.goto(`${BASE}/p/${pin}`); await A.waitForSelector("#j-name");
  await fillJoin(A, "An"); await click(A, "Vào chơi"); await sleep(1200);
  await host.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Bắt đầu làm bài") && !x.disabled), { timeout: 8000 });
  await click(host, "Bắt đầu làm bài"); await sleep(1500);
  let n = 0, firstHidden = "";
  for (let guard = 0; guard < 12; guard++) {
    const t = await text(A);
    if (/Bạn đã làm xong/.test(t)) break;
    if (await A.$("button.opt") && !/Đã ghi nhận|Đúng!|Chưa đúng|Hết giờ/.test(t) && !/Câu tiếp|Xem kết quả/.test(t)) { await A.evaluate(() => document.querySelector("button.opt").click()); await sleep(300); await click(A, "Gửi"); await sleep(1300); n++;
      const t2 = await text(A);
      if (n === 1) { firstHidden = t2; await A.screenshot({ path: `${SP}/shots/71-reveal-${label}.png` }); }
      // chọn xong rồi sang câu
    }
    if (/Câu tiếp|Xem kết quả/.test(await text(A))) { await click(A, "Câu tiếp") || await click(A, "Xem kết quả"); await sleep(900); } else await sleep(500);
  }
  const t1 = firstHidden;
  if (mode === 0) { check(/Đáp án đúng/.test(t1) && /Hạng/.test(t1), "[now] phải thấy đáp án và hạng: " + t1.slice(0, 150)); }
  else { check(/Đã ghi nhận đáp án/.test(t1), `[${label}] thiếu "Đã ghi nhận": ` + t1.slice(0, 150)); check(!/Đáp án đúng|Đúng!|Chưa đúng|Hạng|\+\d+/.test(t1.replace(/Đáp án đúng và điểm sẽ hiện/, "")), `[${label}] lộ kết quả: ` + t1.slice(0, 200)); check(!/\d+ điểm/.test(t1), `[${label}] lộ điểm trong lúc làm`); }
  const done = await text(A); check(/Bạn đã làm xong/.test(done), `[${label}] chưa tới màn hình xong`);
  check(/Đúng \d+\/\d+ câu/.test(done), `[${label}] thiếu số câu đúng`);
  if (mode === 2) check(/Giảng viên không công bố đáp án/.test(done) && !/Xem lại bài/.test(done), "[never] không được có xem lại");
  else { check(/Xem lại bài và đáp án đúng/.test(done), `[${label}] thiếu nút xem lại`); await click(A, "Xem lại bài và đáp án đúng"); await sleep(1200);
    const rv = await text(A); check(/Xem lại bài \(\d+\/\d+ câu đúng\)/.test(rv) && /Đáp án đúng/.test(rv), `[${label}] xem lại lỗi: ` + rv.slice(0, 200));
    await A.screenshot({ path: `${SP}/shots/72-review-${label}.png`, fullPage: false }); }
  const ov = await A.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2); check(!ov, `[${label}] tràn ngang`);
  await host.close(); await A.close();
}
await round(0, "now"); await round(1, "end"); await round(2, "never");
check(errs.length === 0, "lỗi trang: " + errs.join("; "));
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Vấn đề: không có");
await b.close();

// Điểm cố định trên giao diện: ô chọn khi tạo phòng, thông báo cho học sinh ở màn hình chờ, báo cáo có nhãn.
import { BASE, launchBrowser } from "../lib/env.mjs";
import { useSample, fillJoin } from "../lib/h.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const txt = (p) => p.evaluate(() => document.body.innerText);
const click = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button, a, label")].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, t);

async function room(flat) {
  const host = await b.newPage(); await host.setViewport({ width: 1100, height: 1000 }); host.on("pageerror", (e) => errs.push(String(e)));
  await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload();
  await host.waitForSelector('input[type="password"]'); await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
  await useSample(host);
  const box = await host.evaluateHandle(() => [...document.querySelectorAll("label.check")].find((x) => /Điểm cố định theo từng câu/.test(x.textContent))?.querySelector("input"));
  const el = box.asElement();
  check(!!el, "thiếu ô 'Điểm cố định theo từng câu' ở bước Cách chơi");
  if (!el) return null;
  check(!(await el.evaluate((x) => x.checked)), "mặc định không được bật điểm cố định");
  const isOn = () => host.evaluate(() => [...document.querySelectorAll("label.check")].find((x) => /Điểm cố định theo từng câu/.test(x.textContent))?.querySelector("input")?.checked === true);
  for (let k = 0; flat && k < 4 && !(await isOn()); k++) { // tìm lại phần tử mỗi lần (trang có thể vẽ lại khi máy bận)
    await host.evaluate(() => [...document.querySelectorAll("label.check")].find((x) => /Điểm cố định theo từng câu/.test(x.textContent))?.querySelector("input")?.click()); await sleep(300);
  }
  if (flat) check(await isOn(), "không bật được ô điểm cố định");
  await click(host, "Tạo phòng với"); await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 }); await sleep(600);
  const pin = (await txt(host)).match(/PIN\s*(\d{6})/)[1];
  const stu = await b.newPage(); await stu.setViewport({ width: 390, height: 800 }); stu.on("pageerror", (e) => errs.push(String(e)));
  await stu.goto(`${BASE}/p/${pin}`); await fillJoin(stu, flat ? "FlatA" : "NormA"); await click(stu, "Vào chơi"); await sleep(1500);
  return { host, stu, pin };
}

const f = await room(true);
if (f) {
  await f.stu.waitForFunction(() => /điểm cố định|điểm thưởng/.test(document.body.innerText), { timeout: 10000, polling: 250 }).catch(() => {});
  const t = await txt(f.stu);
  check(/tính điểm cố định/.test(t), "học sinh ở phòng điểm cố định phải thấy mẹo 'tính điểm cố định': " + t.slice(0, 200));
  check(/Bằng điểm thì ai tốn ít thời gian hơn xếp trên/.test(t), "phòng chờ phải nói luật khi bằng điểm");
  check(!/cộng điểm thưởng/.test(t), "không được hứa điểm thưởng ở phòng điểm cố định");
}
const n = await room(false);
if (n) {
  await n.stu.waitForFunction(() => /điểm cố định|điểm thưởng/.test(document.body.innerText), { timeout: 10000, polling: 250 }).catch(() => {});
  const t = await txt(n.stu);
  check(/Bằng điểm thì ai tốn ít thời gian hơn xếp trên/.test(t), "phòng chờ phải nói luật khi bằng điểm");
  check(/cộng điểm thưởng/.test(t) && !/tính điểm cố định/.test(t), "phòng thường phải nói về điểm thưởng: " + t.slice(0, 200));
}
check(errs.length === 0, "lỗi trang: " + errs.join("; "));
await b.close();
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Không có vấn đề");
process.exit(problems.length ? 1 : 0);

import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { useSample, fillJoin } from "../lib/h.mjs";
const SP = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const b = await launchBrowser();
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const click = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const errs = [];
async function room(shieldOn) {
  const host = await b.newPage(); await host.setViewport({ width: 1200, height: 1000 });
  host.on("pageerror", (e) => errs.push("host: " + e)); host.on("dialog", (d) => d.accept());
  await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload(); await sleep(400);
  await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
  await useSample(host);
  await host.evaluate(() => [...document.querySelectorAll('input[type="radio"]')][1].click()); await sleep(200);
  const boxes = await host.evaluate(() => [...document.querySelectorAll(".checks input[type=checkbox]")].map((c) => c.checked));
  check(boxes.length === 4 && boxes.every(Boolean), "4 ô chống gian lận phải mặc định bật: " + boxes);
  if (!shieldOn) { await host.evaluate(() => document.querySelectorAll(".checks input[type=checkbox]")[3].click()); await sleep(250); await host.evaluate(() => document.querySelector('[data-group="watermark"] input').click()); await sleep(250); } // tắt cả hạn chế chụp màn hình lẫn watermark
  await click(host, "Tạo phòng với"); await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
  const pin = (await text(host)).match(/PIN[\s|]*(\d{6})/)[1];
  const ctx = await b.createBrowserContext(); const A = await ctx.newPage(); await A.setViewport({ width: 390, height: 800 });
  A.on("pageerror", (e) => errs.push("An: " + e));
  await A.goto(`${BASE}/p/${pin}`); await A.waitForSelector("#j-name");
  await fillJoin(A, "Hà <An>&\"'"); await click(A, "Vào chơi"); await sleep(1200);
  await host.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Bắt đầu làm bài") && !x.disabled), { timeout: 8000 });
  await click(host, "Bắt đầu làm bài"); await sleep(1500);
  return { host, A, pin };
}
// ---- Bật ----
{
  const { host, A } = await room(true);
  const has = await A.evaluate(() => ({ mark: !!document.querySelector(".shot-mark"), bg: getComputedStyle(document.querySelector(".shot-mark") ?? document.body).backgroundImage.slice(0, 60), cover: !!document.querySelector(".shot-cover"), noprint: document.body.classList.contains("no-print") }));
  console.log("bật: ", JSON.stringify(has));
  check(has.mark && has.bg.includes("data:image/svg"), "không có watermark");
  check(!has.cover, "nội dung bị ẩn khi đang xem bình thường");
  check(has.noprint, "chưa chặn in");
  await A.screenshot({ path: `${SP}/shots/60-shield-mark.png` });
  // mất focus -> che
  await A.evaluate(() => { document.hasFocus = () => false; window.dispatchEvent(new Event("blur")); }); await sleep(300);
  check(await A.evaluate(() => !!document.querySelector(".shot-cover")), "mất focus mà nội dung không bị ẩn");
  await A.screenshot({ path: `${SP}/shots/61-shield-cover.png` });
  await A.evaluate(() => { document.hasFocus = () => true; window.dispatchEvent(new Event("focus")); }); await sleep(300);
  check(await A.evaluate(() => !document.querySelector(".shot-cover")), "quay lại mà nội dung vẫn bị ẩn");
  // phím PrintScreen -> che + báo server
  await A.evaluate(() => window.dispatchEvent(new KeyboardEvent("keyup", { key: "PrintScreen", code: "PrintScreen", bubbles: true }))); await sleep(400);
  check(await A.evaluate(() => /ghi lại/.test(document.querySelector(".shot-cover")?.textContent ?? "")), "bấm PrintScreen không che nội dung");
  await sleep(2800);
  check(await A.evaluate(() => !document.querySelector(".shot-cover")), "nội dung không tự hiện lại sau khi bấm phím chụp");
  // Win+Shift+S và Cmd+Shift+4 và Ctrl+P (cách nhau > 2 giây để không bị gộp)
  await sleep(2100);
  await A.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "S", code: "KeyS", metaKey: true, shiftKey: true, bubbles: true }))); await sleep(2300);
  await A.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "$", code: "Digit4", metaKey: true, shiftKey: true, bubbles: true }))); await sleep(500);
  // phím thường không được kích hoạt
  await A.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "a", code: "KeyA", bubbles: true }))); await sleep(2800);
  await sleep(1500);
  const rowShots = await host.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
  console.log("bảng:", rowShots.match(/📷 \d+/)?.[0]);
  check(/📷 3/.test(rowShots), "bảng theo dõi không hiện 3 lần bấm phím chụp: " + rowShots.slice(0, 300));
  await host.screenshot({ path: `${SP}/shots/62-shield-dash.png` });
  // làm xong rồi xem báo cáo
  await click(host, "Kết thúc"); await sleep(400); await click(host, "Kết thúc"); await sleep(2500);
  await sleep(3000); await click(host, "Xem báo cáo"); await sleep(2500);
  await host.evaluate(() => { const li = [...document.querySelectorAll("li")].find((x) => x.textContent.includes("1 người")); [...(li?.querySelectorAll("button") ?? [])].find((x) => x.textContent.includes("Xem"))?.click(); }); await sleep(1800);
  const rep = await text(host);
  check(/Có hạn chế chụp màn hình/i.test(rep) && /Chụp ảnh/i.test(rep), "báo cáo thiếu cấu hình / cột chụp ảnh: " + rep.slice(0, 200));
  await host.screenshot({ path: `${SP}/shots/63-shield-report.png`, fullPage: true });
}
// ---- Tắt ----
{
  const { A } = await room(false);
  const has = await A.evaluate(() => ({ mark: !!document.querySelector(".shot-mark"), noprint: document.body.classList.contains("no-print") }));
  console.log("tắt: ", JSON.stringify(has));
  check(!has.mark && !has.noprint, "tắt hạn chế mà vẫn có watermark / chặn in");
  await A.evaluate(() => { document.hasFocus = () => false; window.dispatchEvent(new Event("blur")); window.dispatchEvent(new KeyboardEvent("keyup", { key: "PrintScreen", code: "PrintScreen", bubbles: true })); }); await sleep(400);
  check(await A.evaluate(() => !document.querySelector(".shot-cover")), "tắt hạn chế mà nội dung vẫn bị ẩn");
}
check(errs.length === 0, "lỗi trang: " + errs.join("; ").slice(0, 300));
console.log(problems.length ? "Vấn đề:\n- " + problems.join("\n- ") : "Tất cả kiểm tra đạt.");
await b.close(); process.exit(problems.length ? 1 : 0);

import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { goEditor, useSample, fillJoin } from "../lib/h.mjs";
const OUT = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await launchBrowser();
const problems = [];
const errs = [];
const mk = async (w, h, isolated = false) => {
  const p = isolated ? await (await browser.createBrowserContext()).newPage() : await browser.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  return p;
};
const clickText = async (p, text) => {
  const ok = await p.evaluate((t) => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith(t) && !x.disabled);
    if (b) { b.click(); return true; } return false;
  }, text);
  if (!ok) problems.push(`không bấm được nút "${text}"`);
};
const bodyText = (p) => p.evaluate(() => document.body.innerText);

// Host tạo phòng
const host = await mk(1280, 800);
await host.goto(`${BASE}/host`);
await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 1500));
await useSample(host);
await sleep(200);
for (let k = 0; k < 3; k++) { await host.evaluate((k) => document.querySelectorAll(".checks input[type=checkbox]")[k].click(), k); await sleep(150); } // tắt đảo: kịch bản này chọn đáp án theo vị trí
await clickText(host, "Tạo phòng với");
await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin = (await bodyText(host)).match(/PIN[\s|]*(\d{6})/)[1];
console.log("PIN:", pin);

// Hai học sinh (khung điện thoại)
const names = ["An", "Bình"];
const ps = [];
for (const n of names) {
  const p = await mk(390, 780, true);
  await p.goto(`${BASE}/p/${pin}`);
  await p.waitForSelector("#j-name");
  await p.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent.includes("Vào chơi")), { timeout: 8000 });
  await fillJoin(p, n);
  await clickText(p, "Vào chơi");
  await p.waitForFunction(() => document.body.innerText.includes("Đã vào phòng"), { timeout: 8000 });
  ps.push(p);
}
await sleep(1500);
await host.screenshot({ path: `${OUT}/1-host-lobby.png` });
await ps[0].screenshot({ path: `${OUT}/2-player-wait.png` });
const lobbyTxt = await bodyText(host);
if (!/2/.test(lobbyTxt)) problems.push("host không thấy 2 người chơi");
if (!lobbyTxt.includes("An") || !lobbyTxt.includes("Bình")) problems.push("host không thấy tên người chơi trong phòng chờ");
if (!(await host.$('button[aria-label^="Loại Hoc Sinh An"]'))) problems.push("thiếu nút loại An");

await clickText(host, "Bắt đầu");
await sleep(800);
await host.screenshot({ path: `${OUT}/3-host-question.png` });
await ps[0].screenshot({ path: `${OUT}/4-player-question.png` });

const total = 5;
for (let q = 0; q < total; q++) {
  // chờ câu hiện ra trên điện thoại
  await ps[0].waitForFunction((n) => document.body.innerText.includes(`Câu ${n}/5`), { timeout: 8000 }, q + 1);
  const isMulti = q === 3;
  if (q === 2) { // câu không giới hạn thời gian
    const t = await bodyText(ps[0]);
    if (!t.includes("∞")) problems.push("câu không giới hạn không hiện ∞");
    await ps[0].screenshot({ path: `${OUT}/10-player-unlimited.png` });
  }
  for (const [i, p] of ps.entries()) {
    const opts = await p.$$("button.opt");
    if (q === 1 && opts.length !== 2) problems.push(`câu 2 phải có 2 phương án, có ${opts.length}`);
    if (q === 2 && opts.length !== 3) problems.push(`câu 3 phải có 3 phương án, có ${opts.length}`);
    if (isMulti) {
      await opts[0].click(); await opts[i === 0 ? 2 : 1].click();
      await clickText(p, "Gửi");
    } else {
      // An chọn đúng (đáp án a ở câu 1, 2; b ở câu 3; a ở câu 5), Bình luôn chọn phương án đầu
      const correctIdx = [0, 0, 1, 0, 0][q];
      await opts[i === 0 ? correctIdx : 0].click();
    }
    if (q === 0 && i === 0) {
      await sleep(400);
      const ht = await bodyText(host);
      if (!/Đã trả lời 1\/2/.test(ht)) problems.push("host không hiện 'Đã trả lời 1/2': " + ht.slice(0, 120).replace(/\n/g, " "));
      await host.screenshot({ path: `${OUT}/14-host-progress.png` });
    }
  }
  // cả hai trả lời => reveal sớm
  await host.waitForFunction(() => document.body.innerText.includes("Top 5"), { timeout: 8000 });
  await sleep(400);
  if (q === 0) {
    await host.screenshot({ path: `${OUT}/5-host-reveal.png` });
    await ps[0].screenshot({ path: `${OUT}/6-player-reveal-An.png` });
    const t6 = await bodyText(ps[0]);
    if (/Top 5/.test(t6)) problems.push("màn hình học sinh vẫn hiện Top 5");
    if (!/Đáp án đúng/.test(t6) || !/Hà Nội/.test(t6)) problems.push("học sinh không thấy đáp án đúng");
    const t7 = await bodyText(ps[1]);
    if (!/Đáp án đúng/.test(t7) || !/Hà Nội/.test(t7)) problems.push("học sinh trả lời sai không thấy đáp án đúng");
    if (!/Hạng \d+ \/ 2/.test(t6)) problems.push("màn hình học sinh không hiện hạng của mình");
    if (!/Điểm cơ bản/.test(t6) || !/Thưởng thời gian/.test(t6) || !/Thưởng chuỗi/.test(t6)) problems.push("thiếu bảng chi tiết điểm");
    await ps[1].screenshot({ path: `${OUT}/7-player-reveal-Binh.png` });
  }
  await clickText(host, q === total - 1 ? "Xem kết quả" : "Câu tiếp");
  await sleep(500);
}
await host.waitForFunction(() => document.body.innerText.includes("Kết thúc"), { timeout: 8000 });
await sleep(500);
await host.screenshot({ path: `${OUT}/8-host-final.png` });
await ps[0].screenshot({ path: `${OUT}/9-player-final.png` });
console.log("Host final:", (await bodyText(host)).replace(/\n+/g, " | ").slice(0, 160));
console.log("An final:", (await bodyText(ps[0])).replace(/\n+/g, " | ").slice(0, 160));

// Tải lại trang học sinh: phải vào lại và giữ điểm
await ps[1].reload();
await ps[1].waitForFunction(() => document.body.innerText.includes("Kết thúc!"), { timeout: 8000 });
console.log("Bình sau reload:", (await bodyText(ps[1])).replace(/\n+/g, " | ").slice(0, 120));

console.log("Lỗi console/trang:", errs.length ? errs : "không có");
console.log("Vấn đề:", problems.length ? problems : "không có");
await browser.close();

import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { inspectXlsx } from "../lib/xlsx.mjs";
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { goEditor, useSample, fillJoin } from "../lib/h.mjs";
const OUT = process.argv[2], K = "dev-secret";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await launchBrowser();
const DL = `${OUT}/dl-xlsx`; rmSync(DL, { recursive: true, force: true }); mkdirSync(DL, { recursive: true });
const cdp = await browser.target().createCDPSession();
await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: DL });
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const mk = async (w, h, isolated = false) => { const p = isolated ? await (await browser.createBrowserContext()).newPage() : await browser.newPage(); await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 }); p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text())); return p; };
const clickText = (p, sel, t) => p.evaluate((sel, t) => { const b = [...document.querySelectorAll(sel)].find((x) => x.textContent.trim().startsWith(t) && !x.disabled); if (b) b.click(); return !!b; }, sel, t);
const body = (p) => p.evaluate(() => document.body.innerText);
const api = async (path, init = {}) => (await fetch(BASE + path, { ...init, headers: { authorization: `Bearer ${K}`, "content-type": "application/json" } })).json();
const HOOK = () => { const orig = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download && this.href.startsWith("blob:")) { const name = this.download; fetch(this.href).then((r) => r.arrayBuffer()).then((b) => { const u = new Uint8Array(b); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); (window.__dl ||= []).push({ name, b64: btoa(s) }); }); } return orig.call(this); }; };
const getDl = async (p, re) => { for (let i = 0; i < 50; i++) { const d = await p.evaluate(() => window.__dl ?? []); const f = d.find((x) => re.test(x.name)); if (f) { const path = `${DL}/${f.name}`; writeFileSync(path, Buffer.from(f.b64, "base64")); return path; } await sleep(200); } return null; };
const waitFile = async (re) => { for (let i = 0; i < 60; i++) { const f = readdirSync(DL).find((x) => re.test(x) && !x.endsWith(".crdownload")); if (f) { await sleep(150); return `${DL}/${f}`; } await sleep(200); } return null; };
// số điểm ảnh đã vẽ trên lớp pháo giấy (0 = trong suốt hoàn toàn)
const painted = (p) => p.evaluate(() => { const c = document.querySelector("canvas.confetti"); if (!c) return -1; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; });
const peak = async (p, ms = 1800) => { let m = -1; const end = Date.now() + ms; while (Date.now() < end) { m = Math.max(m, await painted(p)); await sleep(100); } return m; };

// ---------- Phòng 4 người: An đúng hết, ba bạn còn lại luôn chọn phương án đầu ----------
const host = await mk(1280, 800);
await host.evaluateOnNewDocument(HOOK);
await host.goto(`${BASE}/host`);
await host.waitForSelector('input[type="password"]'); await host.type('input[type="password"]', K); await host.keyboard.press("Enter"); await sleep(1500);
await useSample(host); await sleep(200);
for (let k = 0; k < 3; k++) { await host.evaluate((k) => document.querySelectorAll(".checks input[type=checkbox]")[k].click(), k); await sleep(120); }
await clickText(host, "button", "Tạo phòng với");
await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin = (await body(host)).match(/PIN[\s|]*(\d{6})/)[1];
const names = ["An", "Bình", "Cường", "Dũng"], ps = [];
for (const n of names) {
  const p = await mk(390, 780, true);
  await p.goto(`${BASE}/p/${pin}`);
  await p.waitForSelector("#j-name");
  await p.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent.includes("Vào chơi")), { timeout: 8000 });
  await fillJoin(p, n);
  await clickText(p, "button", "Vào chơi");
  await p.waitForFunction(() => document.body.innerText.includes("Đã vào phòng"), { timeout: 8000 });
  ps.push(p);
}
await sleep(1800);
await clickText(host, "button", "Bắt đầu"); await sleep(800);
let milestone = 0;
for (let q = 0; q < 5; q++) {
  await ps[0].waitForFunction((n) => document.body.innerText.includes(`Câu ${n}/5`), { timeout: 8000 }, q + 1);
  const correctIdx = [0, 0, 1, 0, 0][q];
  for (const [i, p] of ps.entries()) {
    await sleep(i * 120);
    const opts = await p.$$("button.opt");
    if (q === 3) { await opts[0].click(); if (i === 0) await opts[2].click(); else await opts[1].click(); await clickText(p, "button", "Gửi"); }
    else await opts[i === 0 ? correctIdx : 0].click();
  }
  await host.waitForFunction(() => document.body.innerText.includes("Top 5"), { timeout: 8000 });
  if (q === 2) milestone = await peak(ps[0], 900); // An đúng liên tiếp 3 câu: pháo nhỏ ở mốc chuỗi
  await clickText(host, "button", q === 4 ? "Xem kết quả" : "Câu tiếp"); await sleep(500);
}
await host.waitForFunction(() => document.body.innerText.includes("Kết thúc"), { timeout: 8000 });
const hostPx = await peak(host, 1200);
check(hostPx > 0, "máy giảng viên phải bắn pháo giấy khi kết thúc (vẽ: " + hostPx + ")");
check(milestone > 0, "mốc chuỗi đúng 3 câu phải có pháo giấy nhỏ (điểm ảnh vẽ: " + milestone + ")");

const ranks = [];
const finals = await Promise.all(ps.map(async (p) => {
  await p.waitForFunction(() => document.body.innerText.includes("Kết thúc!"), { timeout: 8000 });
  const r = Number(((await body(p)).match(/Hạng (\d+)/) ?? [])[1]);
  if (p === ps[0]) sleep(500).then(() => p.screenshot({ path: `${OUT}/d0-final-confetti.png` }));
  return { r, px: await peak(p, 1500) };
}));
finals.forEach(({ r, px }, i) => {
  ranks.push(r);
  if (r <= 3) check(px > 0, `${names[i]} hạng ${r} phải có pháo giấy (vẽ: ${px})`);
  else check(px === 0, `${names[i]} hạng ${r} không được có pháo giấy (vẽ: ${px})`);
});
check(ranks[0] === 1, "An phải hạng 1: " + ranks);
check(ranks.some((r) => r > 3), "cần ít nhất một bạn ngoài top 3 để thử trường hợp không có pháo: " + ranks);
// giảm chuyển động: không vẽ gì
await ps[0].emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
await ps[0].reload(); await ps[0].waitForFunction(() => document.body.innerText.includes("Kết thúc!"), { timeout: 8000 });
check((await peak(ps[0], 1200)) === 0, "bật giảm chuyển động thì không được có pháo giấy");

// ---------- Báo cáo -> Excel ----------
await sleep(2500);
await clickText(host, "button", "Xem báo cáo"); await sleep(1500);
const list = (await api("/api/sessions")).sessions;
const mine = list.find((s) => s.pin === pin);
check(!!mine, "không thấy buổi chơi vừa xong trong báo cáo");
await clickText(host, "button", "Xem báo cáo"); // buổi mới nhất nằm đầu danh sách
await host.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent.includes("Tải Excel")), { timeout: 8000 }).catch(() => check(false, "không mở được báo cáo / thiếu nút Tải Excel: " + ""));
await clickText(host, "button", "Tải Excel");
const f1 = await getDl(host, /\.xlsx$/);
check(!!f1, "không tải được file Excel của báo cáo");
if (f1) {
  const ref = await api(`/api/sessions/${mine.id}`);
  writeFileSync(`${OUT}/ref.json`, JSON.stringify(ref));
  const x = await inspectXlsx(f1);
  const rk = await x.rows("Xếp hạng"), qs = await x.rows("Theo câu hỏi"), pts = await x.rows("Điểm từng câu"), ovr = await x.rows("Tổng quan");
  const o = { sheets: x.sheets, rank_rows: rk.slice(1), q_rows: qs.slice(1), pt_rows: pts.slice(1), overview: Object.fromEntries(ovr.map((r) => [r[0], r[1]])), freeze: x.freeze(x.sheets.indexOf("Xếp hạng")) === null ? null : "A2" };
  check(JSON.stringify(o.sheets) === JSON.stringify(["Tổng quan", "Xếp hạng", "Theo câu hỏi", "Đáp án đã chọn", "Điểm từng câu"]), "tên sheet sai: " + o.sheets);
  check(o.rank_rows.length === 4, "xếp hạng phải có 4 dòng: " + o.rank_rows.length);
  check(o.rank_rows.every((r, i) => r[0] === ref.players[i].rank && r[1] === ref.players[i].name && r[2] === ref.players[i].studentId && (r[3] ?? "") === ref.players[i].nickname && r[4] === ref.players[i].score), "xếp hạng khác với báo cáo trên máy chủ");
  check(o.rank_rows.every((r) => typeof r[4] === "number" && typeof r[5] === "number"), "điểm và thời gian phải là số");
  check(o.q_rows.length === 5, "phải có 5 dòng theo câu hỏi");
  check(o.q_rows.every((r, i) => r[3] === ref.questions[i].correctCount && r[6] === ref.questions[i].pctCorrect), "số liệu theo câu khác báo cáo");
  check(o.pt_rows.every((r) => r[r.length - 1] === r.slice(3, -1).reduce((a, b) => a + b, 0)), "tổng điểm từng câu không khớp tổng");
  check(o.overview["Số người chơi"] === 4 && o.overview["Mã PIN"] === pin, "tổng quan sai: " + JSON.stringify(o.overview).slice(0, 200));
  check(o.freeze === "A2", "hàng tiêu đề phải cố định: " + o.freeze);
}
// ---------- Kho: Tải về (Excel) rồi nhập lại ----------
const mkq = (t, c = ["a"], type = "single") => ({ type, prompt: t, options: [{ id: "a", text: "Đáp án A" }, { id: "b", text: "Đáp án B" }, { id: "c", text: "Đáp án C" }], correct: c, timeLimitSec: 20, points: 100, explanation: "Giải thích, có dấu phẩy" });
const deck = await api("/api/quizzes", { method: "POST", body: JSON.stringify({ title: "Đề xuất Excel thử", questions: [mkq("Câu một $x^2$"), mkq("Câu hai", ["a", "c"], "multi"), mkq("Câu ba", ["b"])] }) });
await host.evaluate(() => document.querySelectorAll(".tnav button")[1].click()); await sleep(1500);
const opened = await host.evaluate(() => { const li = [...document.querySelectorAll("li")].find((l) => l.querySelector(".qitem-title")?.textContent.trim() === "Đề xuất Excel thử"); const b = li?.querySelector(".more button"); b?.click(); return !!b; });
check(opened, "không mở được menu ⋯ của đề");
await sleep(200);
await clickText(host, ".more-menu button", "Tải về (Excel)");
const f2 = await getDl(host, /^Đề xuất Excel thử\.xlsx$/);
check(!!f2, "không tải được file Excel của đề");
if (f2) {
  // nhập lại đúng file đó vào kho
  const input = await host.$('input[type="file"]');
  check(!!input, "không thấy ô chọn file ở kho");
  if (input) {
    copyFileSync(f2, `${DL}/de-xuat-lai.xlsx`); // puppeteer không tải được file có tên tiếng Việt lên ô chọn file (lỗi của công cụ thử, không phải của ứng dụng)
    await input.uploadFile(`${DL}/de-xuat-lai.xlsx`);
    await host.waitForFunction(() => /Đọc được 3 câu hợp lệ/.test(document.body.innerText), { timeout: 8000 }).catch(() => check(false, "nhập lại file Excel của đề không ra 3 câu hợp lệ: " + "(xem ảnh)"));
    await host.screenshot({ path: `${OUT}/d1-reimport.png` });
  }
}
await api(`/api/quizzes/${deck.id}`, { method: "DELETE" }); await api(`/api/quizzes/${deck.id}?purge=1`, { method: "DELETE" });
if (errs.length) console.log("Lỗi console:", errs.slice(0, 4)); else console.log("Lỗi console: không có");
await browser.close();
if (problems.length) { console.log("Vấn đề:\n- " + problems.join("\n- ")); process.exit(1); } else console.log("Vấn đề: không có");

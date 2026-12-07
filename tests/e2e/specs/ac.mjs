import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { who } from "../../../scripts/ident.mjs";
import WebSocket from "ws";
const SP = process.argv[2]; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const click = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button, a, label")].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const J = JSON.stringify;
async function run(name, vp) {
  const p = await b.newPage(); await p.setViewport({ ...vp, deviceScaleFactor: 1 });
  await p.goto(`${BASE}/host`); await p.evaluate(() => localStorage.clear()); await p.reload(); await sleep(400);
  await p.type('input[type="password"]', "dev-secret"); await p.keyboard.press("Enter"); await sleep(1500);
  await click(p, "Kho bộ đề"); await sleep(600); await p.click(".phead .btn.primary"); await sleep(300);
  await click(p, "Dùng đề mẫu"); await click(p, "Chỉ tạo phòng"); await sleep(600);
  await click(p, "Học sinh tự làm bài"); await sleep(300);
  const el = await p.$$(".panel"); await el[2].scrollIntoView(); await sleep(200);
  await p.screenshot({ path: `${SP}/shots/ac-${name}-1-create.png` });
  await click(p, "Tạo phòng với"); await p.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
  const pin = (await p.evaluate(() => document.body.innerText)).match(/PIN[\s|]*(\d{6})/)[1];
  // 3 học sinh, 1 rời màn hình nhiều lần + trả lời nhanh
  const ws = [];
  for (let i = 0; i < 3; i++) { const w = new WebSocket(`${BASE.replace(/^http/, "ws")}/ws/${pin}`); w.msgs = []; w.on("message", (d) => w.msgs.push(JSON.parse(d))); await new Promise((r) => w.once("open", r)); w.send(J({ type: "join", ...who(["An", "Bình", "Chi"][i]), token: Buffer.from(Array.from({ length: 24 }, () => Math.floor(Math.random() * 256))).toString("base64url") })); ws.push(w); }
  await sleep(3000); console.log((await p.evaluate(() => document.body.innerText)).replace(/\n+/g, " | ").slice(0, 400)); console.log("joined", ws.map((w) => w.msgs.map((m) => m.type).join()), await click(p, "Bắt đầu làm bài")); await sleep(1200); console.log(ws[1].msgs.map((m) => m.type).join());
  for (let k = 0; k < 4; k++) ws[1].send(J({ type: "away", ms: 4000 + k * 1000 }));
  const q = ws[1].msgs.filter((m) => m.type === "question").pop();
  ws[1].send(J({ type: "answer", pos: q.pos, response: [q.options[0].id], clientMs: 100 })); await sleep(1800);
  await p.screenshot({ path: `${SP}/shots/ac-${name}-2-dash.png` });
  await click(p, "Kết thúc"); await sleep(300); await click(p, "Kết thúc"); await sleep(2500);
  await click(p, "Báo cáo"); await sleep(1000);
  await p.screenshot({ path: `${SP}/shots/ac-${name}-3-reports.png` });
  const rows = await p.$$(".list li, .cards li, tr"); 
  await click(p, "Chi tiết") || await click(p, "Xem"); await sleep(1200);
  await p.screenshot({ path: `${SP}/shots/ac-${name}-4-report.png`, fullPage: true });
  ws.forEach((w) => w.close());
}
await run("desk", { width: 1280, height: 900 });
await run("mob", { width: 390, height: 844 });
await b.close();

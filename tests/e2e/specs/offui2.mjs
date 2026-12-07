import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import WebSocket from "ws";
import { fillJoin } from "../lib/h.mjs";
const SP = process.argv[2]; const HTTP = `${BASE}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const q = (n) => ({ type: "single", prompt: "Câu " + n, options: [{ id: "a", text: "Đúng" }, { id: "b", text: "Sai" }], correct: ["a"], timeLimitSec: 20, points: 100 });
const r = await fetch(`${HTTP}/api/rooms`, { method: "POST", headers: { authorization: "Bearer dev-secret", "content-type": "application/json" }, body: JSON.stringify({ quiz: [q(1), q(2)], title: "t", settings: { mode: "self", shuffleQuestions: false, shuffleOptions: false } }) });
const { pin } = await r.json();
const host = new WebSocket(`${BASE.replace(/^http/, "ws")}/ws/${pin}`); await new Promise((r) => host.once("open", r)); host.send(JSON.stringify({ type: "hostAuth", key: "dev-secret" }));
const b = await launchBrowser();
const A = await b.newPage(); await A.setViewport({ width: 390, height: 800 });
const text = () => A.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const click = (t) => A.evaluate((t) => { const x = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
await A.evaluateOnNewDocument(() => {
  const Real = window.WebSocket; window.__drop = false;
  window.WebSocket = class extends Real {
    constructor(...a) {
      super(...a);
      const send = this.send.bind(this); this.send = (d) => { if (!window.__drop) send(d); };
      const add = this.addEventListener.bind(this);
      let onmsg = null;
      Object.defineProperty(this, "onmessage", { get: () => onmsg, set: (f) => { onmsg = f; add("message", (e) => { if (!window.__drop) f(e); }); } });
      if (window.__drop) setTimeout(() => { try { this.close(); } catch {} }, 300);
    }
  };
});
const c = await A.createCDPSession(); await c.send("Network.enable");
const T0=Date.now(); const lg=(x)=>console.log("  ["+((Date.now()-T0)/1000).toFixed(1)+"s]",x);
c.on("Network.webSocketCreated",()=>lg("WS tạo")); c.on("Network.webSocketClosed",()=>lg("WS đóng")); c.on("Network.webSocketFrameReceived",(e)=>{const d=e.response.payloadData; if(d!=="pong") lg("<< "+d.slice(0,60)+ (d.includes("rejoined") ? " endsAt-serverNow=" + (JSON.parse(d).question.endsAt-JSON.parse(d).question.serverNow) + " comp=" + JSON.parse(d).comp : ""));}); c.on("Network.webSocketFrameSent",(e)=>{const d=e.response.payloadData; lg(">> "+d.slice(0,60));});
await A.goto(`${HTTP}/p/${pin}`); await A.waitForSelector("#j-name");
await fillJoin(A, "An"); await click("Vào chơi"); await sleep(1200);
await sleep(500); host.send(JSON.stringify({ type: "start" })); await sleep(1500);
console.log("trước:", (await text()).slice(0, 80));
await A.evaluate(() => { window.__drop = true; });
await sleep(14000);
await A.evaluate(() => { window.__drop = false; window.dispatchEvent(new Event("online")); });
const t0 = Date.now(); let note = false, left = [];
for (let i = 0; i < 12; i++) { await sleep(1000); const t = await text(); if (/cộng thêm \d+ giây/.test(t)) note = true; left.push(t.match(/Câu 1\/2 \| (\d+)/)?.[1] ?? "-"); }
console.log("giây còn lại sau khi có mạng:", left.join(","));
console.log("ghi chú bù giờ:", note);
check(note, "không thấy ghi chú được cộng giây");
check(left.some((x) => x !== "-" && +x > 8), "thời gian còn lại không được trả lại");
await click("A") ; await A.evaluate(() => document.querySelector("button.opt")?.click()); await sleep(1500);
const end = await text(); console.log("sau khi bấm:", end.slice(0, 100));
check(/Đúng rồi|Chính xác|\+\d+/.test(end), "đáp án sau khi nối lại không được chấm");
await A.screenshot({ path: `${SP}/shots/41-offline-back.png` });
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Vấn đề: không có");
await b.close(); host.close();

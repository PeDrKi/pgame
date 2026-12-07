import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { fillJoin } from "../lib/h.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const b = await launchBrowser();
const O = [{ id: "a", text: "1" }, { id: "b", text: "2" }];
const quiz = [
  { type: "single", prompt: "Q1", options: O, correct: ["a"], timeLimitSec: 30 },
  { type: "single", prompt: "Q2", options: O, correct: ["a"], timeLimitSec: 30 },
];
const { pin } = await (await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { authorization: "Bearer dev-secret", "content-type": "application/json" }, body: JSON.stringify({ quiz }) })).json();
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const click = (p, t) => p.evaluate((t) => [...document.querySelectorAll("button")].find((x) => x.textContent.includes(t))?.click(), t);
const net = async (p, cfg) => { const c = await p.createCDPSession(); await c.send("Network.enable"); await c.send("Network.emulateNetworkConditions", cfg); return c; };
const OFF = { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 };
const SLOW3G = { offline: false, latency: 400, downloadThroughput: 50 * 1024, uploadThroughput: 25 * 1024 };
const ON = { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };

// Học sinh vào trên mạng 3G chậm
const ctx = await b.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport({ width: 390, height: 780 });
const cdp = await net(p, SLOW3G);
let t = Date.now(); await p.goto(`${BASE}/p/${pin}`, { waitUntil: "load", timeout: 60000 });
console.log(`1) tải trang học sinh trên 3G chậm: ${Date.now() - t} ms`);
await p.waitForSelector("#j-name", { timeout: 30000 });
await fillJoin(p, "An");
await click(p, "Vào chơi"); await sleep(3000);
console.log("2) sau khi vào:", await text(p));
check((await text(p)).includes("An"), "chưa thấy đã vào phòng trên 3G");

// Host (WebSocket thuần)
const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/ws/${pin}`); await new Promise((r) => (ws.onopen = r));
const hm = []; ws.onmessage = (e) => hm.push(JSON.parse(e.data));
ws.send(JSON.stringify({ type: "hostAuth", key: "dev-secret" })); await sleep(300);
ws.send(JSON.stringify({ type: "start" })); await sleep(2500);
console.log("3) câu 1:", await text(p));

// Mất mạng hoàn toàn, bấm trả lời, sau đó có mạng lại
await cdp.send("Network.emulateNetworkConditions", OFF);
await p.evaluate(() => { window.dispatchEvent(new Event("offline")); });
await sleep(500);
await p.evaluate(() => document.querySelector("button.opt").click()); await sleep(800);
const offTxt = await text(p);
console.log("4) mất mạng + bấm trả lời:", offTxt);
await sleep(14000); // vượt ngưỡng phát hiện kết nối chết
console.log("5) vẫn mất mạng 14s:", (await text(p)).slice(0, 200));
check(!hm.some((m) => m.type === "roster" && m.answered >= 1), "server đã nhận đáp án khi học sinh đang offline (không thể)");
await cdp.send("Network.emulateNetworkConditions", ON);
await p.evaluate(() => { window.dispatchEvent(new Event("online")); });
await sleep(7000);
const after = await text(p);
console.log("6) có mạng lại:", after);
const ro = [...hm].reverse().find((m) => m.type === "roster");
console.log("   host thấy đã trả lời:", ro?.answered, "/", ro?.total);
check(ro?.answered === 1, "đáp án gửi lúc offline không tới server sau khi có mạng lại");

// Đóng câu, kiểm tra kết quả riêng tới đúng
ws.send(JSON.stringify({ type: "skip", pos: 0 })); await sleep(3000);
const rtxt = await text(p); console.log("7) kết quả:", rtxt);
check(/điểm|Đúng|đúng/i.test(rtxt), "không thấy kết quả sau khi reveal");

// Offline lúc reveal, host sang câu 2, học sinh nối lại phải thấy câu 2
await cdp.send("Network.emulateNetworkConditions", OFF);
await sleep(300);
ws.send(JSON.stringify({ type: "next", pos: 0 })); await sleep(1000);
await cdp.send("Network.emulateNetworkConditions", ON);
await p.evaluate(() => window.dispatchEvent(new Event("online")));
await sleep(7000);
const q2 = await text(p); console.log("8) nối lại sau khi host chuyển câu:", q2);
check(q2.includes("Q2"), "không phục hồi sang câu 2 sau khi nối lại");

// Chuyển tab ẩn/hiện không làm hỏng
console.log("Vấn đề:", problems.length ? problems : "không có");
await b.close(); process.exit(0);

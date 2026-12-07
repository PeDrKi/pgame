import { BASE, D1, launchBrowser } from "../lib/env.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const p = await b.newPage(); const c = await p.createCDPSession(); await c.send("Network.enable");
const problems = [];
await p.goto(`${BASE}/p/123456`, { waitUntil: "networkidle0" });
await p.waitForSelector("input, button");
const ready = await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; await new Promise((res) => { if (navigator.serviceWorker.controller) res(); else navigator.serviceWorker.addEventListener("controllerchange", res); setTimeout(res, 4000); }); return !!r.active; });
console.log("SW active:", ready);
await p.reload({ waitUntil: "networkidle0" }); await sleep(800); // lần tải thứ 2 để chắc chắn đã lưu vỏ
await c.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
for (const path of ["/p/123456", "/host"]) {
  try {
    const t0 = Date.now(); await p.goto(`${BASE}` + path, { waitUntil: "domcontentloaded", timeout: 15000 });
    await p.waitForSelector("input, button", { timeout: 10000 });
    console.log(`offline ${path}: giao diện hiện sau ${Date.now() - t0}ms`);
  } catch (e) { problems.push(`offline ${path}: ${e.message}`); }
}
// phục hồi mạng: ứng dụng vẫn bình thường
await c.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
await p.goto(`${BASE}/p/123456`, { waitUntil: "networkidle0" });
console.log("online lại:", (await p.$("input")) ? "ok" : "lỗi");
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Không có vấn đề");
await b.close();

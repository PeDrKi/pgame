import { BASE, D1, launchBrowser } from "../lib/env.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
async function measure(name, path, prof, cold = true) {
  const ctx = await b.createBrowserContext(); const p = await ctx.newPage();
  const c = await p.createCDPSession(); await c.send("Network.enable"); await c.send("Network.setCacheDisabled", { cacheDisabled: cold });
  await c.send("Network.emulateNetworkConditions", prof);
  let bytes = 0, reqs = 0; c.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; reqs++; });
  const t0 = Date.now(); await p.goto(`${BASE}` + path, { waitUntil: "domcontentloaded" });
  await p.waitForSelector("input, button", { timeout: 60000 }); const t1 = Date.now() - t0;
  await sleep(500);
  console.log(`${name.padEnd(28)} hiện giao diện sau ${(t1 / 1000).toFixed(1)}s, ${reqs} yêu cầu, ${(bytes / 1024).toFixed(0)} KB`);
  await ctx.close();
}
const slow3g = { offline: false, latency: 400, downloadThroughput: 50 * 1024, uploadThroughput: 25 * 1024 }; // ~400 kbps
const fast3g = { offline: false, latency: 150, downloadThroughput: 190 * 1024, uploadThroughput: 90 * 1024 };
for (const [n, prof] of [["3G chậm (400kbps, 400ms)", slow3g], ["3G nhanh (1.5Mbps, 150ms)", fast3g]]) {
  console.log("== " + n);
  await measure("học sinh /p/123456", "/p/123456", prof);
  await measure("giảng viên /host", "/host", prof);
}
await b.close();

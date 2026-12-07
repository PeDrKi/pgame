import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { useSample } from "../lib/h.mjs";
const SP = process.argv[2]; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
for (const [n, vp] of [["desk", { width: 1100, height: 900 }], ["mob", { width: 390, height: 844 }]]) {
  const p = await b.newPage(); await p.setViewport(vp);
  await p.goto(`${BASE}/host`); await p.evaluate(() => localStorage.clear()); await p.reload(); await sleep(400);
  await p.type('input[type="password"]', "dev-secret"); await p.keyboard.press("Enter"); await sleep(1500);
  await useSample(p);
  await p.evaluate(() => [...document.querySelectorAll('input[type="radio"]')][1].click()); await sleep(300);
  await p.evaluate(() => document.querySelector(".subsettings").scrollIntoView({ block: "center" })); await sleep(300);
  await p.screenshot({ path: `${SP}/shots/42-autonext-${n}.png` }); await p.close();
}
await b.close();

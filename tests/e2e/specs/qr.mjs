import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { createRequire } from "module";
import { useSample, fillJoin } from "../lib/h.mjs";
const require = createRequire(import.meta.url);
const SP = process.argv[2];
const jsQR = require("jsqr"); const { PNG } = require("pngjs");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const b = await launchBrowser();
const ctx = b.defaultBrowserContext(); await ctx.overridePermissions(`${BASE}`, ["clipboard-read", "clipboard-write"]);
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const click = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const decode = async (el) => { const png = PNG.sync.read(await el.screenshot()); const r = jsQR(new Uint8ClampedArray(png.data), png.width, png.height); return r?.data; };
const errs = [];
const host = await b.newPage(); await host.setViewport({ width: 1100, height: 1000 }); host.on("pageerror", (e) => errs.push(String(e)));
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload(); await sleep(400);
await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
await useSample(host);
await click(host, "Tạo phòng với"); await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin = (await text(host)).match(/PIN[\s|]*(\d{6})/)[1];
await host.waitForSelector("svg.qrbox", { timeout: 8000 });
const want = `${BASE}/p/${pin}`;
const got = await decode(await host.$("svg.qrbox")); console.log("QR nhỏ giải mã:", got);
check(got === want, "QR nhỏ giải mã sai: " + got);
await host.screenshot({ path: `${SP}/shots/50-qr-lobby.png` });
// sao chép liên kết
await click(host, "Sao chép liên kết"); await sleep(300);
const clip = await host.evaluate(() => navigator.clipboard.readText()); console.log("clipboard:", clip);
check(clip === want, "clipboard sai: " + clip);
check(/Đã sao chép/.test(await text(host)), "không báo đã sao chép");
// phóng to
await click(host, "Phóng to mã QR"); await sleep(400);
const big = await host.$(".qroverlay svg.qrbox"); check(!!big, "không mở được QR lớn");
const bb = await big.boundingBox(); console.log("QR lớn:", Math.round(bb.width), "px");
check(bb.width > 300, "QR lớn chưa đủ lớn");
check((await decode(big)) === want, "QR lớn giải mã sai");
await host.screenshot({ path: `${SP}/shots/51-qr-overlay.png` });
await host.keyboard.press("Escape"); await sleep(200);
check(!(await host.$(".qroverlay")), "Esc không đóng QR lớn");
// học sinh vào bằng liên kết đã sao chép
const A = await (await b.createBrowserContext()).newPage(); A.on("pageerror", (e) => errs.push("An: " + e));
await A.goto(got); await A.waitForSelector("#j-name");
await fillJoin(A, "An"); await click(A, "Vào chơi"); await sleep(1200);
await host.waitForFunction(() => /Người chơi/.test(document.body.innerText) && /\bAn\b/.test(document.body.innerText), { timeout: 8000 }).catch(() => problems.push("học sinh vào bằng liên kết không hiện ở phòng"));
// bắt đầu, rồi vẫn mở được QR trong lúc chơi
await click(host, "Bắt đầu"); await sleep(1500);
check(await click(host, "Mã QR"), "không có nút Mã QR khi đang chơi");
await sleep(300); check(!!(await host.$(".qroverlay svg.qrbox")), "QR không hiện khi đang chơi");
// điện thoại
await host.keyboard.press("Escape");
await host.setViewport({ width: 390, height: 800 }); await host.reload(); await sleep(2000);
await host.screenshot({ path: `${SP}/shots/52-qr-mobile.png` });
const ov = await host.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2); check(!ov, "tràn ngang trên điện thoại");
check(errs.length === 0, "lỗi trang: " + errs.join("; "));
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Vấn đề: không có");
await b.close();

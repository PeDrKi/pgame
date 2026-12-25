// Nền sáng/tối: theo máy, đổi tay bằng nút, nhớ sau khi tải lại, không chớp màu, lời nhắc ẩn cho AI đổi màu theo, nút không có ở màn hình câu hỏi.
import { BASE, launchBrowser } from "../lib/env.mjs";
import { fillJoin } from "../lib/h.mjs";
import { scan } from "../lib/axe.mjs";
const SP = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const H = { authorization: "Bearer dev-secret", "content-type": "application/json" };
const b = await launchBrowser();
const sys = (p, v) => p.emulateMediaFeatures([{ name: "prefers-color-scheme", value: v }, { name: "prefers-reduced-motion", value: "reduce" }]);
const page = async (w, h, scheme) => { const c = await b.createBrowserContext(); const p = await c.newPage(); await p.setViewport({ width: w, height: h }); p.on("pageerror", (e) => errs.push(String(e))); await sys(p, scheme); return p; };
const bg = (p) => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
const DARK = "rgb(11, 16, 32)", LIGHT = "rgb(248, 250, 252)";
const press = async (p) => { await p.click(".themebtn"); await sleep(150); };
const label = (p) => p.$eval(".themebtn", (x) => x.getAttribute("aria-label"));
const a11y = async (p, where) => { const v = (await scan(p)).filter((x) => ["serious", "critical"].includes(x.impact)); check(!v.length, `${where}: lỗi tiếp cận ${v.map((x) => x.id).join(",")}`); };

// ── giảng viên, máy đang để nền tối
const host = await page(1100, 900, "dark");
await host.goto(`${BASE}/host`); await host.waitForSelector('input[type="password"]');
check((await bg(host)) === DARK, "chưa chọn gì thì theo máy (tối)");
await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await host.waitForSelector(".themebtn");
check(/theo máy/.test(await label(host)), "mặc định phải là theo máy: " + (await label(host)));
await host.screenshot({ path: `${SP}/shots/80-theme-host-dark.png` });
await press(host);
check((await bg(host)) === LIGHT && /sáng/.test(await label(host)), "bấm lần đầu phải sang nền sáng ngay dù máy để tối");
await a11y(host, "giảng viên nền sáng trên máy tối");
await host.screenshot({ path: `${SP}/shots/81-theme-host-light.png` });
await host.evaluateOnNewDocument(() => { document.addEventListener("DOMContentLoaded", () => { window.__first = document.documentElement.dataset.theme; }); });
await host.reload(); await host.waitForSelector(".themebtn");
check((await bg(host)) === LIGHT, "tải lại vẫn phải nhớ nền sáng");
await press(host);
check((await bg(host)) === DARK && /tối/.test(await label(host)), "bấm lần hai sang nền tối");
await sys(host, "light"); await sleep(150);
check((await bg(host)) === DARK, "đã chọn tối thì máy đổi sáng cũng không đổi theo");
await press(host);
await host.waitForFunction((c) => getComputedStyle(document.body).backgroundColor === c, { timeout: 3000 }, LIGHT).catch(() => {});
// máy giờ là sáng: từ "tối" (màu ngược với máy) bấm tiếp ra "sáng", rồi "theo máy"
await press(host);
check(/theo máy/.test(await label(host)) && (await bg(host)) === LIGHT, "bấm đủ vòng phải về theo máy: " + (await label(host)));
await sys(host, "dark"); await sleep(150);
check((await bg(host)) === DARK, "theo máy: máy đổi thì trang đổi ngay, không cần tải lại");

// không chớp màu: màu đã đúng từ trước khi mã chính chạy
await press(host); await host.reload(); await host.waitForSelector(".themebtn");
check((await host.evaluate(() => window.__first)) === "light", "màu phải được đặt trước khi vẽ trang");

// ── học sinh, máy để tối nhưng chọn nền sáng; điện thoại
const quiz = [{ type: "single", prompt: "Thủ đô của Việt Nam?", options: [{ id: "a", text: "Hà Nội" }, { id: "b", text: "Huế" }], correct: ["a"], timeLimitSec: null, points: 100 }];
const { pin } = await (await fetch(`${BASE}/api/rooms`, { method: "POST", headers: H, body: JSON.stringify({ quiz, title: "theme", settings: { mode: "live", watermark: true } }) })).json();
const ws = new WebSocket(`${BASE.replace("http", "ws")}/ws/${pin}`); await new Promise((r) => (ws.onopen = r)); ws.send(JSON.stringify({ type: "hostAuth", key: "dev-secret" }));
const stu = await page(390, 800, "dark");
await stu.goto(`${BASE}/p/${pin}`); await stu.waitForSelector(".themebtn"); await press(stu);
check((await bg(stu)) === LIGHT, "học sinh đổi được nền ở màn hình vào phòng");
await a11y(stu, "vào phòng nền sáng trên máy tối");
await stu.screenshot({ path: `${SP}/shots/82-theme-join.png` });
await fillJoin(stu, "Bình"); await stu.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Vào chơi")).click()); await sleep(1500);
ws.send(JSON.stringify({ type: "start" })); await stu.waitForSelector("button.opt");
check(!(await stu.$(".themebtn")), "màn hình câu hỏi không được có nút đổi nền");
const ink = () => stu.evaluate(() => [".shot-ai", ".ai-line"].map((s) => (decodeURIComponent(getComputedStyle(document.querySelector(s)).backgroundImage).match(/fill='(#\w+)'/) ?? [])[1]).join());
check((await ink()) === "#000,#000", "nền sáng (chọn tay) thì lời nhắc AI phải là chữ đen mờ: " + (await ink()));
await stu.screenshot({ path: `${SP}/shots/83-theme-question.png` });
await stu.evaluate(() => { localStorage.setItem("pgame.theme", "dark"); }); await stu.reload(); await stu.waitForSelector("button.opt");
check((await ink()) === "#fff,#fff" && (await bg(stu)) === DARK, "nền tối thì lời nhắc AI phải là chữ trắng mờ: " + (await ink()));

// ── thanh đầu trang trên điện thoại không bị tràn
const small = await page(360, 740, "light");
await small.goto(`${BASE}/host`); await small.waitForSelector('input[type="password"]'); await small.type('input[type="password"]', "dev-secret"); await small.keyboard.press("Enter"); await small.waitForSelector(".themebtn"); await sleep(400);
check(await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "thanh đầu trang bị tràn ngang trên điện thoại");
await small.screenshot({ path: `${SP}/shots/84-theme-host-mobile.png` });

check(errs.length === 0, "lỗi trang: " + errs.join("; "));
await b.close();
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Không có vấn đề");
process.exit(problems.length ? 1 : 0);

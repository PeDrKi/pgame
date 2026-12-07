import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import { useSample, fillJoin } from "../lib/h.mjs";
const SP = process.argv[2]; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const b = await launchBrowser();
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
const click = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const errs = [];
const host = await b.newPage(); await host.setViewport({ width: 1100, height: 1000 }); host.on("pageerror", (e) => errs.push(String(e)));
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload(); await sleep(400);
await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
await useSample(host); await click(host, "Tạo phòng với"); await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
const pin = (await text(host)).match(/PIN[\s|]*(\d{6})/)[1];
await sleep(800);
check(/Chưa có ai vào phòng/.test(await text(host)) && !!(await host.$(".dots")), "host: không có trạng thái chờ có chấm nhảy");
const A = await (await b.createBrowserContext()).newPage(); await A.setViewport({ width: 390, height: 800 }); A.on("pageerror", (e) => errs.push("An: " + e));
await A.goto(`${BASE}/p/${pin}`); await A.waitForSelector("#j-name");
await fillJoin(A, "Minh Anh"); await click(A, "Vào chơi"); await A.waitForSelector(".wait", { timeout: 6000 });
await sleep(2500); await A.screenshot({ path: `${SP}/shots/60-wait-mobile.png` });
const t = await text(A); console.log(t.slice(0, 220));
check(/Xin chào, Minh Anh/.test(t), "không có lời chào"); check(/Chờ giảng viên bắt đầu/.test(t), "thiếu dòng chờ"); check(/💡/.test(t), "thiếu mẹo");
const n = await A.evaluate(() => document.querySelectorAll(".wait .fl").length); check(n === 10, "số hình trôi " + n);
const anim = await A.evaluate(() => getComputedStyle(document.querySelector(".wait .fl")).animationName); check(anim === "wait-drift", "hình không có hoạt ảnh: " + anim);
const tip1 = await A.evaluate(() => document.querySelector(".wait-tip").textContent); await sleep(6500);
const tip2 = await A.evaluate(() => document.querySelector(".wait-tip").textContent); check(tip1 !== tip2, "mẹo không đổi sau 6 giây");
const ov = await A.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2); check(!ov, "tràn ngang");
// người thứ hai vào: số người cập nhật ở cả hai màn hình
const B = await (await b.createBrowserContext()).newPage(); await B.goto(`${BASE}/p/${pin}`); await B.waitForSelector("#j-name");
await fillJoin(B, "Bình"); await click(B, "Vào chơi"); await sleep(2500);
check(/2\s*\|?\s*người chơi trong phòng/.test(await text(A)), "số người chơi không cập nhật: " + (await text(A)).slice(0, 120));
const namesA = await A.$$eval(".wait-names li", (l) => l.map((x) => x.textContent)); console.log("A thấy:", namesA.join(", "));
check(namesA.includes("Minh Anh (bạn)") && namesA.includes("Bình"), "A không thấy đủ tên: " + namesA);
const namesB = await B.$$eval(".wait-names li", (l) => l.map((x) => x.textContent)); console.log("B thấy:", namesB.join(", "));
check(namesB.includes("Minh Anh") && namesB.includes("Bình (bạn)"), "B không thấy đủ tên: " + namesB);
// tải lại trang của B: vẫn thấy danh sách
await B.reload(); await B.waitForSelector(".wait-names li", { timeout: 8000 }); await sleep(800);
check((await B.$$eval(".wait-names li", (l) => l.length)) === 2, "B tải lại mà danh sách sai");
// người thứ ba vào: A và B tự cập nhật; rồi giảng viên loại người đó: tên biến mất
const C = await (await b.createBrowserContext()).newPage(); await C.goto(`${BASE}/p/${pin}`); await C.waitForSelector("#j-name");
await fillJoin(C, "Cường"); await click(C, "Vào chơi"); await sleep(2200);
check((await A.$$eval(".wait-names li", (l) => l.map((x) => x.textContent))).includes("Cường"), "A không thấy Cường vào");
host.on("dialog", (d) => d.accept());
await host.evaluate(() => { const x = document.querySelector('button.x[aria-label^="Loại Hoc Sinh Cường"]'); x && x.click(); }); await sleep(2200);
check(!(await A.$$eval(".wait-names li", (l) => l.map((x) => x.textContent))).includes("Cường"), "Cường bị loại mà A vẫn thấy");
await host.screenshot({ path: `${SP}/shots/61-wait-host.png` });
await A.screenshot({ path: `${SP}/shots/62-wait-names.png` });
// giảm chuyển động: nội dung vẫn hiện, không có hoạt ảnh
await A.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]); await sleep(300);
const rm = await A.evaluate(() => getComputedStyle(document.querySelector(".wait .fl")).animationName); check(rm === "none", "giảm chuyển động không tắt hoạt ảnh: " + rm);
check(/Xin chào/.test(await text(A)), "giảm chuyển động làm mất nội dung");
// tối + bắt đầu: màn hình chờ biến mất
await click(host, "Bắt đầu"); await sleep(1500); check(!(await A.$(".wait")), "vẫn còn màn hình chờ sau khi bắt đầu");
check(errs.length === 0, "lỗi trang: " + errs.join("; "));
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Vấn đề: không có");
await b.close();

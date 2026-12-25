// Danh sách lớp trên giao diện: thêm bằng cách dán, chọn khi tạo phòng, học sinh sai MSSV/họ tên bị từ chối với thông báo rõ, đúng thì vào được, phòng chờ đếm, báo cáo liệt kê người vắng.
import { BASE, launchBrowser } from "../lib/env.mjs";
import { goEditor, fillJoin } from "../lib/h.mjs";
import { scan } from "../lib/axe.mjs";
const OUT = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launchBrowser();
const problems = [], errs = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const txt = (p) => p.evaluate(() => document.body.innerText);
const clickBtn = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll("button, a")].find((x) => x.textContent.trim().startsWith(t) && !x.disabled); if (x) x.click(); return !!x; }, t);
const CSV = "type,prompt,a,b,c,d,correct,time,points,explanation\nsingle,Thủ đô của Việt Nam là gì?,Huế,Hà Nội,Đà Nẵng,,b,15,100,\n";
const ROSTER = "STT\tMSSV\tHọ đệm\tTên\n1\t21001234\tNguyễn Văn\tAn\n2\t21001235\tTrần Thị\tBình\n3\t21001236\tLê Văn\tCường\n";

const host = await b.newPage(); await host.setViewport({ width: 1000, height: 1000 }); host.on("pageerror", (e) => errs.push(String(e)));
await host.goto(`${BASE}/host`); await host.evaluate(() => localStorage.clear()); await host.reload();
await host.waitForSelector('input[type="password"]'); await host.type('input[type="password"]', "dev-secret"); await host.keyboard.press("Enter"); await sleep(1500);
await goEditor(host); await clickBtn(host, "Bảng / CSV"); await sleep(250);
await host.$eval('textarea[aria-label="Nội dung đề"]', (el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); }, CSV); await sleep(400);
await clickBtn(host, "Chỉ tạo phòng"); await sleep(1200);

// ── 1) Thêm danh sách lớp bằng cách dán (cột Họ đệm + Tên tách riêng)
let t = await txt(host);
check(/Danh sách lớp/.test(t) && /Không dùng danh sách lớp/.test(t), "thiếu bước Danh sách lớp khi tạo phòng");
check(await host.$eval('input[name="roster"]', (e) => e.checked), "mặc định phải là Không dùng danh sách lớp");
await clickBtn(host, "Thêm danh sách lớp"); await sleep(400);
check(await host.evaluate(() => document.activeElement?.id === "rs-name"), "mở hộp thoại phải focus vào ô tên danh sách");
await host.type("#rs-name", "DHKT15A Lập trình Web");
await host.$eval("#rs-text", (el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); }, ROSTER); await sleep(300);
t = await txt(host);
check(/Đọc được\s*3\s*sinh viên/.test(t), "phải đọc được 3 sinh viên: " + (t.match(/Đọc được.*|Không đọc được.*/) || ["?"])[0]);
check(/21001234\s*·\s*Nguyễn Văn An/.test(t), "xem trước phải ghép Họ đệm + Tên: " + t.slice(t.indexOf("Xem trước"), t.indexOf("Xem trước") + 120));
const ax = await scan(host).catch(() => null);
if (ax) check(!ax.some((v) => ["serious", "critical"].includes(v.impact)), "hộp thoại danh sách lớp có lỗi tiếp cận: " + ax.map((v) => v.id).join(","));
// Esc đóng, Tab không thoát hộp thoại
await host.keyboard.press("Escape"); await sleep(250);
check(!(await host.$('[aria-labelledby="rs-title"]')), "Esc phải đóng hộp thoại");
await clickBtn(host, "Thêm danh sách lớp"); await sleep(300);
for (let i = 0; i < 9; i++) await host.keyboard.press("Tab");
check(await host.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), "Tab phải được giữ trong hộp thoại");
check(await host.$eval("#rs-name", (e) => e.value === ""), "mở lại hộp thoại phải trống");
await host.type("#rs-name", "DHKT15A Lập trình Web");
await host.$eval("#rs-text", (el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); }, ROSTER); await sleep(300);
await clickBtn(host, "Lưu danh sách"); await sleep(1000);
t = await txt(host);
check(!(await host.$('[aria-labelledby="rs-title"]')), "lưu xong phải đóng hộp thoại");
check(/DHKT15A Lập trình Web/.test(t) && /3 sinh viên/.test(t), "danh sách mới phải hiện trong bước chọn: " + t.slice(t.indexOf("Danh sách lớp"), t.indexOf("Danh sách lớp") + 300));
check(await host.evaluate(() => [...document.querySelectorAll('input[name="roster"]')].filter((x) => x.checked).length === 1 && [...document.querySelectorAll('label.check')].find((l) => /DHKT15A/.test(l.textContent))?.querySelector("input").checked), "danh sách vừa lưu phải được chọn sẵn");

// ── 2) Sửa danh sách: mở lại thấy đủ 3 người, xóa hai bước
await host.evaluate(() => document.querySelector('button[aria-label^="Sửa danh sách"]').click()); await sleep(700);
check(await host.$eval("#rs-text", (e) => /Nguyễn Văn An/.test(e.value) && e.value.split("\n").length === 4), "sửa: phải nạp lại đủ danh sách");
await host.keyboard.press("Escape"); await sleep(250);
const delSel = 'button[aria-label^="Xóa danh sách"]';
await host.$eval(delSel, (e) => e.click()); await sleep(250);
check(/Bấm lại để xóa/.test(await txt(host)), "xóa phải cần bấm hai lần");
await host.evaluate(() => document.body.click()); await host.evaluate(() => document.activeElement?.blur()); await sleep(300);

// ── 3) Tạo phòng với danh sách lớp
await clickBtn(host, "Tạo phòng với"); await sleep(1500);
await host.waitForFunction(() => /PIN\s*\d{6}/.test(document.body.innerText), { timeout: 8000 });
t = await txt(host);
const pin = t.match(/PIN[\s\n]*(\d{6})/)[1];
check(/Danh sách lớp\s*DHKT15A Lập trình Web: đã vào\s*0\/3 sinh viên/.test(t.replace(/\s+/g, " ")), "phòng chờ phải hiện danh sách lớp 0/3: " + t.replace(/\s+/g, " ").slice(t.indexOf("Danh sách lớp"), t.indexOf("Danh sách lớp") + 160));

// ── 4) Học sinh: sai MSSV / sai họ tên bị từ chối; đúng thì vào
const stu = await b.newPage(); await stu.setViewport({ width: 420, height: 900 }); stu.on("pageerror", (e) => errs.push(String(e)));
await stu.goto(`${BASE}/p/${pin}`); await stu.waitForSelector("#j-name");
await fillJoin(stu, "x", { name: "Nguyễn Văn An", sid: "21009999", alias: "" }); await clickBtn(stu, "Vào chơi"); await sleep(900);
t = await txt(stu);
check(/chỉ dành cho sinh viên trong danh sách lớp/.test(t), "MSSV không có trong danh sách phải báo rõ: " + t.slice(0, 200));
await fillJoin(stu, "x", { name: "Nguyễn Văn Bảo", sid: "21001234", alias: "" }); await clickBtn(stu, "Vào chơi"); await sleep(900);
check(/chỉ dành cho sinh viên trong danh sách lớp/.test(await txt(stu)), "đúng MSSV sai họ tên phải bị từ chối");
check(await stu.$eval("#j-name", (e) => !!e), "bị từ chối thì vẫn ở màn hình điền thông tin");
await fillJoin(stu, "x", { name: "nguyen van an", sid: "21001234", alias: "" }); await clickBtn(stu, "Vào chơi");
await stu.waitForSelector(".wait", { timeout: 8000 });
t = await txt(stu);
check(/Nguyễn Văn An/.test(t), "vào được thì hiện họ tên chuẩn trong danh sách: " + t.slice(0, 120));
await host.waitForFunction(() => /đã vào\s*1\/3/.test(document.body.innerText.replace(/\s+/g, " ")), { timeout: 8000 }).catch(() => {});
check(/đã vào\s*1\/3/.test((await txt(host)).replace(/\s+/g, " ")), "phòng chờ phải đếm 1/3 sau khi một sinh viên vào");

// ── 5) Chơi một câu rồi xem báo cáo: Bình và Cường vắng
await clickBtn(host, "Bắt đầu"); await stu.waitForSelector("button.opt", { timeout: 8000 }); await sleep(500);
await stu.evaluate(() => [...document.querySelectorAll("button.opt")].find((x) => /Hà Nội/.test(x.innerText)).click()); await sleep(1500);
await clickBtn(host, "Kết thúc câu"); await sleep(1200);
await clickBtn(host, "Xem kết quả"); await sleep(2500);
await clickBtn(host, "Báo cáo"); await sleep(1200);
await clickBtn(host, "Xem báo cáo"); await sleep(1500);
await clickBtn(host, "Xem báo cáo"); await sleep(1500);
t = await txt(host);
check(/Vắng mặt\s*\(2\/3\)/.test(t), "báo cáo phải có mục Vắng mặt (2/3): " + (t.match(/Vắng mặt.*/) || ["(không có)"])[0]);
check(/21001235/.test(t) && /Trần Thị Bình/.test(t) && /21001236/.test(t) && /Lê Văn Cường/.test(t), "danh sách vắng phải có Bình và Cường");
check(!/21001234\s+Nguyễn Văn An[\s\S]*Vắng/.test(t.slice(t.indexOf("Vắng mặt"))) , "An đã chơi không được nằm trong danh sách vắng");
await host.bringToFront(); await host.screenshot({ path: `${OUT}/shots/roster-report.png`, fullPage: true });

console.log("Lỗi trang:", errs.length ? errs : "không có");
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Không có vấn đề");
await b.close(); process.exit(0);

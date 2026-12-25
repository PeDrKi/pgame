// Kiểm tra giới hạn nhập sai mã giảng viên: khóa theo địa chỉ, đúng mã vẫn bị chặn khi đang khóa, địa chỉ khác không ảnh hưởng,
// đăng nhập đúng thì xóa bộ đếm, phiên có chữ ký không bị chặn, mã gốc dùng làm Bearer cũng bị đếm, mã gốc qua WebSocket bị khóa theo phòng.
// Mỗi phần dùng một "địa chỉ" giả riêng qua tiêu đề CF-Connecting-IP (Cloudflare tự đặt tiêu đề này ở bản chạy thật) nên không ảnh hưởng kịch bản khác.
import WebSocket from "ws";
const HTTP = process.env.BASE ?? "http://localhost:8787";
const K1 = process.env.HOST_SECRET ?? "dev-secret";
const MAX = 8;
const problems = [];
const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const login = (key, ip) => fetch(HTTP + "/api/login", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify({ key }) });
const api = (cred, ip, path = "/api/me") => fetch(HTTP + path, { headers: { authorization: `Bearer ${cred}`, "cf-connecting-ip": ip } });

// A: sai đủ MAX lần thì khóa
const A = "203.0.113.10", B = "203.0.113.11";
const codes = [];
for (let i = 0; i < MAX; i++) codes.push((await login("sai-ma-" + i, A)).status);
check(codes.every((c) => c === 401), `${MAX} lần sai đầu phải đều trả 401: ${codes}`);
const locked = await login("sai-ma-nữa", A);
check(locked.status === 429, "lần thứ " + (MAX + 1) + " phải bị khóa (429), nhận " + locked.status);
const body = await locked.json();
const ra = Number(locked.headers.get("retry-after"));
check(body.error === "too_many_attempts" && body.retryAfter > 0 && ra > 0 && ra <= 900, "thiếu retry-after hợp lệ: " + JSON.stringify(body) + " / " + ra);
const rightLocked = await login(K1, A);
check(rightLocked.status === 429, "đang khóa thì ngay cả mã đúng cũng bị chặn, nhận " + rightLocked.status);
// địa chỉ khác không bị ảnh hưởng
const okB = await login(K1, B);
check(okB.status === 200, "địa chỉ khác phải đăng nhập được, nhận " + okB.status);
const tokB = (await okB.json()).token;
// phiên có chữ ký không bị chặn kể cả từ địa chỉ đang khóa
check((await api(tokB, A)).status === 200, "phiên đăng nhập hợp lệ không được bị chặn khi địa chỉ đang khóa");
// mã gốc làm Bearer từ địa chỉ đang khóa bị chặn, địa chỉ khác thì được
check((await api(K1, A)).status === 429, "mã gốc dùng làm Bearer từ địa chỉ đang khóa phải bị chặn");
check((await api(K1, B)).status === 200, "mã gốc dùng làm Bearer từ địa chỉ khác phải được");

// C: đăng nhập đúng xóa bộ đếm
const C = "203.0.113.12";
for (let i = 0; i < MAX - 1; i++) await login("sai-" + i, C);
check((await login(K1, C)).status === 200, "sai MAX-1 lần rồi nhập đúng phải vào được");
const afterC = [];
for (let i = 0; i < MAX - 1; i++) afterC.push((await login("sai-lai-" + i, C)).status);
check(afterC.every((c) => c === 401), "sau khi đăng nhập đúng bộ đếm phải về 0: " + afterC);

// D: mã gốc sai làm Bearer cũng bị đếm; không có Authorization hoặc phiên sai không bị đếm
const D = "203.0.113.13";
for (let i = 0; i < 20; i++) await fetch(HTTP + "/api/me", { headers: { "cf-connecting-ip": D } });
for (let i = 0; i < 20; i++) await api("v1.teacher.1.AAAA", D);
check((await login(K1, D)).status === 200, "yêu cầu không có mã hoặc phiên giả không được tính vào lần sai");
const E = "203.0.113.14";
for (let i = 0; i < MAX; i++) await api("doan-" + i, E);
check((await api("doan-nua", E)).status === 429, `${MAX} lần đoán mã gốc làm Bearer phải bị khóa`);
check((await login(K1, E)).status === 429, "khóa chung cho đăng nhập và Bearer cùng một địa chỉ");

// F: mã gốc qua WebSocket bị khóa theo phòng, phiên v1 thì không
const F = "203.0.113.15";
const tokF = (await (await login(K1, F)).json()).token;
const created = await (await fetch(HTTP + "/api/rooms", { method: "POST", headers: { authorization: `Bearer ${tokF}`, "content-type": "application/json", "cf-connecting-ip": F }, body: JSON.stringify({ quiz: [{ prompt: "Q", options: [{ id: "a", text: "1" }, { id: "b", text: "2" }], correct: ["a"], timeLimitSec: 10 }], title: "logintest" }) })).json();
const pin = created.pin;
check(/^\d{6}$/.test(pin), "không tạo được phòng thử: " + JSON.stringify(created));
const ws = (key) => new Promise((res) => { const w = new WebSocket(HTTP.replace("http", "ws") + `/ws/${pin}`); const r = { ready: false, code: null, reason: "" }; w.on("open", () => w.send(JSON.stringify({ type: "hostAuth", key }))); w.on("message", (d) => { if (JSON.parse(d.toString()).type === "hostReady") r.ready = true; }); w.on("close", (c, why) => { r.code = c; r.reason = String(why); res(r); }); setTimeout(() => { r.ready = r.ready; w.close(); }, 1200); });
for (let i = 0; i < MAX; i++) await ws("doan-ws-" + i);
const lockedWs = await ws(K1);
check(!lockedWs.ready && lockedWs.reason === "too_many_attempts", "mã gốc đúng nhưng phòng đang khóa dò mã phải bị đóng: " + JSON.stringify(lockedWs));
const sessWs = await ws(tokF);
check(sessWs.ready, "chủ phòng dùng phiên v1 vẫn phải vào được dù học sinh gửi mã sai nhiều lần: " + JSON.stringify(sessWs));

// phòng "ngủ" (không ai gửi gì khoảng 10 giây là mất bộ nhớ) không được làm mất khóa
await sleep(20000);
const afterSleep = await ws("doan-sau-khi-ngu");
check(afterSleep.reason === "too_many_attempts", "sau khi phòng ngủ vẫn phải còn khóa: " + JSON.stringify(afterSleep));

// gửi dồn nhiều mã sai cùng lúc cũng chỉ được thử đúng MAX lần, ở cả đăng nhập, Bearer và WebSocket
const count = (cs, v) => cs.filter((c) => c === v).length;
const burst = await Promise.all(Array.from({ length: 80 }, (_, i) => login("don-" + i, "203.0.113.16").then((r) => r.status)));
check(count(burst, 401) === MAX && count(burst, 429) === 80 - MAX, `gửi dồn đăng nhập: ${count(burst, 401)} lần được thử, phải là ${MAX}`);
const burstApi = await Promise.all(Array.from({ length: 80 }, (_, i) => api("don-" + i, "203.0.113.17").then((r) => r.status)));
check(count(burstApi, 401) === MAX, `gửi dồn Bearer: ${count(burstApi, 401)} lần được thử, phải là ${MAX}`);
// IPv6: đổi phần sau của địa chỉ không thoát được khóa
const v6 = []; for (let i = 0; i < MAX + 1; i++) v6.push((await login("v6-" + i, `2001:db8:7:7::${i + 1}`)).status);
check(v6.at(-1) === 429, "đổi địa chỉ trong cùng dải IPv6 vẫn phải bị khóa: " + v6);

console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Tất cả kiểm tra đạt");
process.exit(problems.length ? 1 : 0);

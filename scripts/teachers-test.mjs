// Kiểm tra 2 tài khoản giảng viên: dữ liệu tách biệt, mã sai bị từ chối, chỉ chủ phòng mới điều khiển phòng.
// Cần: `npm run dev` đang chạy, .dev.vars có HOST_SECRET và HOST_SECRET_2.
import WebSocket from "ws";
import { who } from "./ident.mjs";
const HTTP = process.env.BASE ?? "http://localhost:8787";
const K1 = process.env.HOST_SECRET ?? "dev-secret";
const K2 = process.env.HOST_SECRET_2 ?? "dev-secret-2";
const problems = [];
const check = (c, m) => { if (!c) problems.push(m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = (key, path, method = "GET", body) =>
  fetch(HTTP + path, { method, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const O = [{ id: "a", text: "1" }, { id: "b", text: "2" }];
const quiz = [{ prompt: "Q1", options: O, correct: ["a"], timeLimitSec: 10 }];

check((await call("sai-ma", "/api/quizzes")).status === 401, "mã sai phải bị 401");
check((await call("", "/api/quizzes")).status === 401, "mã rỗng phải bị 401");

// Kho đề tách biệt
const id1 = (await (await call(K1, "/api/quizzes", "POST", { title: "Đề của GV1", questions: quiz })).json()).id;
const id2 = (await (await call(K2, "/api/quizzes", "POST", { title: "Đề của GV2", questions: quiz })).json()).id;
const l1 = (await (await call(K1, "/api/quizzes")).json()).quizzes.map((q) => q.title);
const l2 = (await (await call(K2, "/api/quizzes")).json()).quizzes.map((q) => q.title);
check(l1.includes("Đề của GV1") && !l1.includes("Đề của GV2"), "GV1 thấy sai đề: " + l1);
check(l2.includes("Đề của GV2") && !l2.includes("Đề của GV1"), "GV2 thấy sai đề: " + l2);
check((await call(K2, `/api/quizzes/${id1}`)).status === 404, "GV2 đọc được đề của GV1");
check((await call(K2, `/api/quizzes/${id1}`, "PUT", { title: "hack", questions: quiz })).status === 404, "GV2 sửa được đề của GV1");
await call(K2, `/api/quizzes/${id1}`, "DELETE");
check((await call(K1, `/api/quizzes/${id1}`)).status === 200, "GV2 xóa được đề của GV1");

// Phòng chơi: báo cáo về đúng chủ, mã của người kia không điều khiển được phòng
const mkRoom = async (key, title) => (await (await call(key, "/api/rooms", "POST", { quiz, title })).json()).pin;
const open = (pin) => new Promise((res) => { const w = new WebSocket(`ws://localhost:8787/ws/${pin}`.replace("ws://localhost:8787", HTTP.replace("http", "ws"))); w.msgs = []; w.codes = []; w.on("message", (d) => w.msgs.push(JSON.parse(d))); w.on("close", (c) => w.codes.push(c)); w.on("open", () => res(w)); });
const pin1 = await mkRoom(K1, "Buổi của GV1");
const pin2 = await mkRoom(K2, "Buổi của GV2");
const wrong = await open(pin1); wrong.send(JSON.stringify({ type: "hostAuth", key: K2 })); await sleep(500);
check(wrong.codes[0] === 1008, "GV2 điều khiển được phòng của GV1");
const right = await open(pin1); right.send(JSON.stringify({ type: "hostAuth", key: K1 })); await sleep(500);
check(right.msgs.some((m) => m.type === "hostReady"), "chủ phòng không vào được phòng của mình");
const h2 = await open(pin2); h2.send(JSON.stringify({ type: "hostAuth", key: K2 }));
const play = async (host, pin, nick) => {
  const p = await open(pin); p.send(JSON.stringify({ type: "join", ...who(nick), token: nick.repeat(20).slice(0, 32) })); await sleep(1300);
  host.send(JSON.stringify({ type: "start" })); await sleep(700);
  p.send(JSON.stringify({ type: "answer", pos: 0, response: ["a"] })); await sleep(900);
  host.send(JSON.stringify({ type: "next", pos: 0 })); await sleep(700);
  host.send(JSON.stringify({ type: "next", pos: 0 })); await sleep(1500);
};
await play(right, pin1, "An"); await play(h2, pin2, "Bao");
const s1 = (await (await call(K1, "/api/sessions")).json()).sessions.map((s) => s.title);
const s2 = (await (await call(K2, "/api/sessions")).json()).sessions.map((s) => s.title);
check(s1.includes("Buổi của GV1") && !s1.includes("Buổi của GV2"), "báo cáo GV1 sai: " + s1);
check(s2.includes("Buổi của GV2") && !s2.includes("Buổi của GV1"), "báo cáo GV2 sai: " + s2);
const sid1 = (await (await call(K1, "/api/sessions")).json()).sessions.find((s) => s.title === "Buổi của GV1").id;
check((await call(K2, `/api/sessions/${sid1}`)).status === 404, "GV2 xem được báo cáo của GV1");
await call(K2, `/api/sessions/${sid1}`, "DELETE");
check((await call(K1, `/api/sessions/${sid1}`)).status === 200, "GV2 xóa được báo cáo của GV1");

// ---------- Phiên đăng nhập ----------
const login = (key) => fetch(HTTP + "/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key }) });
check((await login("sai-ma")).status === 401, "đăng nhập sai mã phải 401");
check((await login("")).status === 401, "đăng nhập mã rỗng phải 401");
const tk1 = await (await login(K1)).json();
const tk2 = await (await login(K2)).json();
check(tk1.token?.startsWith("v1.") && !tk1.token.includes(K1), "phiên GV1 sai định dạng hoặc lộ mã");
check(tk1.owner === "teacher" && tk2.owner === "teacher2", "chủ phiên sai");
check((await call(tk1.token, "/api/me")).status === 200, "phiên GV1 không dùng được cho API");
// Dữ liệu qua phiên khớp với dữ liệu qua mã gốc, đúng chủ
const viaTok = (await (await call(tk2.token, "/api/quizzes")).json()).quizzes.map((q) => q.title);
check(viaTok.includes("Đề của GV2") && !viaTok.includes("Đề của GV1"), "phiên GV2 thấy sai kho đề");
// Giả mạo
const [v, ow, exp, sig] = tk1.token.split(".");
check((await call(`${v}.teacher2.${exp}.${sig}`, "/api/me")).status === 401, "đổi chủ phiên thành GV2 phải bị từ chối");
check((await call(`${v}.${ow}.${Number(exp) + 100000}.${sig}`, "/api/me")).status === 401, "kéo dài hạn phiên phải bị từ chối");
check((await call(`${v}.${ow}.${exp}.${sig.slice(0, -2)}AA`, "/api/me")).status === 401, "chữ ký sai phải bị từ chối");
check((await call(`${v}.${ow}.1.${sig}`, "/api/me")).status === 401, "phiên hết hạn phải bị từ chối");
check((await call("v1.teacher.x", "/api/me")).status === 401, "phiên sai cấu trúc phải bị từ chối");
// Điều khiển phòng bằng phiên: chỉ chủ phòng
const pinT = (await (await call(tk1.token, "/api/rooms", "POST", { quiz, title: "Phòng qua phiên" })).json()).pin;
const okWs = await open(pinT); okWs.send(JSON.stringify({ type: "hostAuth", key: tk1.token })); await sleep(500);
check(okWs.msgs.some((m) => m.type === "hostReady"), "chủ phòng dùng phiên không vào được phòng");
const badWs = await open(pinT); badWs.send(JSON.stringify({ type: "hostAuth", key: tk2.token })); await sleep(500);
check(badWs.codes[0] === 1008, "phiên GV2 điều khiển được phòng của GV1");
const fakeWs = await open(pinT); fakeWs.send(JSON.stringify({ type: "hostAuth", key: `${v}.teacher.${exp}.${sig.slice(0, -2)}AA` })); await sleep(500);
check(fakeWs.codes[0] === 1008, "phiên giả điều khiển được phòng");

console.log(problems.length ? "Vấn đề:\n- " + problems.join("\n- ") : "Tất cả kiểm tra đạt.");
process.exit(problems.length ? 1 : 0);

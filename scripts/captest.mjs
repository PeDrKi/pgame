// Phòng đông: đủ 300 người thì người thứ 301 bị từ chối ("full"); phòng chờ chỉ liệt kê tối đa 60 tên nhưng đếm đúng tổng;
// bảng theo dõi của giảng viên khi cả phòng trả lời cùng lúc được gộp (không gửi một tin mỗi lượt trả lời).
import WebSocket from "ws";
import { who } from "./ident.mjs";
const HTTP = process.argv[2] ?? process.env.BASE ?? "http://localhost:8787";
const WS = HTTP.replace(/^http/, "ws");
const SECRET = process.env.HOST_SECRET ?? "dev-secret";
const N = 300;
const problems = []; const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tok = () => Buffer.from(Array.from({ length: 24 }, () => Math.floor(Math.random() * 256))).toString("base64url");
const quiz = [{ type: "single", prompt: "Q", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], correct: ["a"], timeLimitSec: 20 }];
const { pin } = await (await fetch(`${HTTP}/api/rooms`, { method: "POST", headers: { authorization: `Bearer ${SECRET}`, "content-type": "application/json" }, body: JSON.stringify({ quiz, title: "captest" }) })).json();
const open = () => new Promise((res, rej) => { const w = new WebSocket(`${WS}/ws/${pin}`); w.once("open", () => res(w)); w.once("error", rej); });

const host = await open(); const hostMsgs = []; host.on("message", (d) => hostMsgs.push(JSON.parse(d.toString())));
host.send(JSON.stringify({ type: "hostAuth", key: SECRET })); await sleep(300);

const players = []; let lastJoined = null;
await Promise.all(Array.from({ length: N }, async (_, i) => {
  const ws = await open(); const p = { ws, msgs: [] };
  ws.on("message", (d) => { const m = JSON.parse(d.toString()); p.msgs.push(m); if (m.type === "question") ws.send(JSON.stringify({ type: "answer", pos: m.pos, response: ["a"] })); });
  const joined = new Promise((r) => ws.on("message", (d) => { const m = JSON.parse(d.toString()); if (m.type === "joined" || m.type === "error") r(m); }));
  ws.send(JSON.stringify({ type: "join", ...who(`HS${String(i).padStart(3, "0")}`), token: tok() }));
  const m = await joined; check(m.type === "joined", `người ${i} không vào được: ${JSON.stringify(m)}`);
  if (m.count === N) lastJoined = m;
  players.push(p);
}));
await sleep(1500);
const extra = await open();
const r = new Promise((res) => extra.on("message", (d) => res(JSON.parse(d.toString()))));
extra.send(JSON.stringify({ type: "join", ...who("HSextra"), token: tok() }));
check((await r).code === "full", "người thứ 301 phải bị từ chối với mã full");
extra.close();
const names = players.flatMap((p) => p.msgs.filter((m) => m.type === "lobby").map((m) => m.names?.length ?? 0));
check(names.length > 0 && Math.max(...names) <= 60, "danh sách tên ở phòng chờ phải ≤ 60: " + Math.max(...names));
check(players.some((p) => p.msgs.some((m) => m.type === "lobby" && m.count === N)), "số người ở phòng chờ phải đếm đủ 300");

// cả phòng trả lời cùng lúc: số tin "roster" giảng viên nhận phải ít hơn nhiều so với số lượt trả lời
const before = hostMsgs.filter((m) => m.type === "roster").length;
host.send(JSON.stringify({ type: "start" })); await sleep(4000);
const rosters = hostMsgs.filter((m) => m.type === "roster").length - before;
check(rosters < 40, `bảng theo dõi phải được gộp (nhận ${rosters} tin roster cho ${N} lượt trả lời)`);
const lastRoster = hostMsgs.filter((m) => m.type === "roster").at(-1);
check(lastRoster && lastRoster.answered === N && lastRoster.total === N, "tin roster cuối phải phản ánh đủ " + N + " người đã trả lời: " + JSON.stringify([lastRoster?.answered, lastRoster?.total]));

players.forEach((p) => p.ws.close()); host.close();
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Tất cả kiểm tra đạt");
process.exit(problems.length ? 1 : 0);

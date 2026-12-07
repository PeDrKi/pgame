import { BASE, D1, launchBrowser } from "../lib/env.mjs";
import WebSocket from "ws";
import { who } from "../../../scripts/ident.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const O = [{ id: "a", text: "Một" }, { id: "b", text: "Hai" }];
const quiz = [
  { prompt: "Q1 không giới hạn", options: O, correct: ["a"], timeLimitSec: null },
  { prompt: "Q2 không giới hạn", options: O, correct: ["a"], timeLimitSec: null },
  { prompt: "Q3 không giới hạn", options: O, correct: ["b"], timeLimitSec: null },
];
const { pin } = await (await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { authorization: "Bearer dev-secret", "content-type": "application/json" }, body: JSON.stringify({ quiz }) })).json();
const open = () => new Promise((r) => { const w = new WebSocket(`${BASE.replace(/^http/, "ws")}/ws/${pin}`); w.msgs = []; w.closed = null; w.on("message", (d) => w.msgs.push(JSON.parse(d))); w.on("close", (c) => (w.closed = c)); w.on("open", () => r(w)); });
const last = (w, t) => [...w.msgs].reverse().find((m) => m.type === t);
const send = (w, o) => w.send(JSON.stringify(o));
const host = await open(); send(host, { type: "hostAuth", key: "dev-secret" }); await sleep(300);
check(last(host, "roster")?.players.length === 0, "host không nhận roster rỗng khi vào");

const join = async (nick) => { const w = await open(); w.token = Buffer.from(Array.from({ length: 24 }, () => Math.floor(Math.random() * 256))).toString("base64url"); send(w, { type: "join", ...who(nick), token: w.token }); await sleep(150); return w; };
const A = await join("An"), B = await join("Bình"), C = await join("Cúc");
await sleep(1300); // chờ gộp 1 giây
let r = last(host, "roster");
console.log("1) roster ở phòng chờ:", r.players.map((p) => `${p.nick}${p.connected ? "" : "(off)"}`).join(", "));
check(r.players.length === 3 && r.players.every((p) => p.connected), "roster phòng chờ sai");
check(![A, B, C].some((w) => w.msgs.some((m) => m.type === "roster")), "học sinh nhận được roster của host");

// Kick Bình ở phòng chờ, rồi tên "Bình" dùng lại được
const bId = r.players.find((p) => p.nick === "Bình").id;
send(host, { type: "kick", playerId: bId }); await sleep(1300);
console.log("2) sau kick, B đóng với mã:", B.closed, "| roster:", last(host, "roster").players.map((p) => p.nick).join(", "));
check(B.closed === 4000, "người bị loại không bị đóng kết nối 4000");
check(last(host, "roster").players.length === 2, "roster còn sai sau kick");
const B2 = await join("Bình"); await sleep(1300);
check(last(B2, "joined") && !last(B2, "error"), "tên của người bị loại không dùng lại được");
const BtokenOld = B.token;
const Bre = await open(); send(Bre, { type: "rejoin", token: BtokenOld }); await sleep(200);
check(last(Bre, "error")?.code === "invalid_token", "token của người bị loại vẫn vào lại được");

// Câu 1: tiến độ
send(host, { type: "start" }); await sleep(400);
let pr = last(host, "roster"); console.log(`3) Q1 bắt đầu: đã trả lời ${pr.answered}/${pr.total}`);
check(pr.answered === 0 && pr.total === 3, "tiến độ ban đầu sai");
send(A, { type: "answer", pos: 0, response: ["a"] }); await sleep(300);
pr = last(host, "roster"); console.log(`   An trả lời: ${pr.answered}/${pr.total}`);
check(pr.answered === 1, "tiến độ không tăng");
check(!last(A, "reveal"), "reveal sớm khi còn người chưa trả lời");

// Kick người chưa trả lời (Cúc) khi mọi người khác đã trả lời => tự lộ đáp án (câu không giới hạn thời gian)
send(B2, { type: "answer", pos: 0, response: ["b"] }); await sleep(300);
check(!last(A, "reveal"), "reveal sớm khi Cúc chưa trả lời");
const cId = last(host, "roster").players.find((p) => p.nick === "Cúc").id;
send(host, { type: "kick", playerId: cId }); await sleep(500);
console.log("4) kick Cúc (chưa trả lời) -> An nhận reveal:", !!last(A, "reveal"));
check(last(A, "reveal") && last(B2, "reveal"), "câu bị kẹt sau khi loại người chưa trả lời");
check(last(A, "reveal")?.correct?.[0] === "a" && !("top5" in last(A, "reveal")), "reveal của học sinh sai (phải có correct, không có top5)");
check(last(host, "reveal")?.top5?.length === 2, "reveal của host thiếu top5");

// Câu 2
send(host, { type: "next", pos: 0 }); await sleep(300);
send(A, { type: "answer", pos: 1, response: ["a"] }); await sleep(300);
check(!last(A, "reveal") || last(A, "reveal").pos === 0, "reveal Q2 quá sớm");
B2.close(); await sleep(600);
console.log("5) Bình rớt mạng sau khi An trả lời -> reveal Q2:", last(A, "reveal")?.pos === 1);
check(last(A, "reveal")?.pos === 1, "câu kẹt khi người chưa trả lời rớt mạng");
const rr = last(host, "roster"); console.log("   roster:", rr.players.map((p) => `${p.nick}${p.connected ? "" : "(off)"}`).join(", "));
check(rr.players.find((p) => p.nick === "Bình")?.connected === false, "roster không đánh dấu mất kết nối");

// Nếu TẤT CẢ rớt mạng thì không tự lộ (tránh reveal vô nghĩa)
send(host, { type: "next", pos: 1 }); await sleep(300); A.close(); await sleep(500);
check(!last(host, "reveal") || last(host, "reveal").pos !== 2, "reveal khi không còn ai kết nối");
console.log("6) mọi người rớt mạng -> không tự reveal Q3:", !(last(host, "reveal")?.pos === 2));
console.log("Vấn đề:", problems.length ? problems : "không có");
process.exit(0);

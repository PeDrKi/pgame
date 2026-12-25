// Điểm cố định theo câu (settings timeBonus=false, streakBonus=false): mỗi câu đúng đúng bằng điểm của câu, bất kể nhanh chậm hay chuỗi đúng;
// phòng thường vẫn có thưởng. Kiểm tra ở cả hai chế độ (cả lớp và tự làm).
import WebSocket from "ws";
import { who } from "./ident.mjs";
const HTTP = process.argv[2] ?? process.env.BASE ?? "http://localhost:8787";
const WS = HTTP.replace(/^http/, "ws");
const SECRET = process.env.HOST_SECRET ?? "dev-secret";
const problems = []; const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tok = () => Buffer.from(Array.from({ length: 24 }, () => Math.floor(Math.random() * 256))).toString("base64url");
const O = [{ id: "a", text: "A" }, { id: "b", text: "B" }];
const quiz = [
  { type: "single", prompt: "Câu 1", options: O, correct: ["a"], timeLimitSec: 20, points: 100 },
  { type: "single", prompt: "Câu 2", options: O, correct: ["a"], timeLimitSec: 20, points: 50 },
  { type: "single", prompt: "Câu 3", options: O, correct: ["a"], timeLimitSec: 20, points: 150 },
  { type: "single", prompt: "Câu 4", options: O, correct: ["a"], timeLimitSec: 20, points: 100 },
];
const POINTS = quiz.map((q) => q.points);
const open = (pin) => new Promise((res, rej) => { const w = new WebSocket(`${WS}/ws/${pin}`); w.once("open", () => res(w)); w.once("error", rej); });
const mkRoom = async (settings) => (await (await fetch(`${HTTP}/api/rooms`, { method: "POST", headers: { authorization: `Bearer ${SECRET}`, "content-type": "application/json" }, body: JSON.stringify({ quiz, title: "flat", settings }) })).json()).pin;

async function play(label, settings, mode) {
  const pin = await mkRoom({ ...settings, mode, shuffleQuestions: false, shuffleOptions: false });
  const host = await open(pin); const hm = []; host.on("message", (d) => hm.push(JSON.parse(d.toString())));
  host.send(JSON.stringify({ type: "hostAuth", key: SECRET })); await sleep(300);
  const ws = await open(pin); const msgs = [];
  let myScore = 0;
  ws.on("message", (d) => {
    const m = JSON.parse(d.toString()); msgs.push(m);
    if (m.type === "question") ws.send(JSON.stringify({ type: "answer", pos: m.pos, response: ["a"] })); // trả lời đúng ngay lập tức, mọi câu
    if (m.type === "result" && mode === "self") setTimeout(() => ws.send(JSON.stringify({ type: "next", pos: m.pos })), 150); // tự làm: tự bấm "Câu tiếp"
  });
  ws.send(JSON.stringify({ type: "join", ...who("Flat"), token: tok() })); await sleep(500);
  const joined = msgs.find((m) => m.type === "joined");
  host.send(JSON.stringify({ type: "start" }));
  if (mode === "self") {
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline && !msgs.some((m) => m.type === "done" || m.type === "final" || m.type === "selfDone")) await sleep(100);
    await sleep(300);
  } else {
    for (let q = 0; q < quiz.length; q++) {
      const dl = Date.now() + 20000;
      while (Date.now() < dl && !hm.some((m) => m.type === "reveal" && m.pos === q)) await sleep(100);
      await sleep(300);
      host.send(JSON.stringify({ type: "next", pos: q }));
    }
    await sleep(800);
  }
  const results = msgs.filter((m) => m.type === "result");
  ws.close(); host.close();
  return { joined, results, final: [...msgs, ...hm].filter((m) => m.type === "final").at(-1) };
}

for (const mode of ["live", "self"]) {
  const flat = await play("flat", { timeBonus: false, streakBonus: false }, mode);
  check(flat.joined?.flat === true, `[${mode}] joined.flat phải true ở phòng điểm cố định`);
  check(flat.results.length === quiz.length, `[${mode}] thiếu kết quả: ${flat.results.length}/${quiz.length}`);
  flat.results.forEach((r, i) => {
    check(r.correct && r.points === POINTS[i] && r.base === POINTS[i] && r.timeBonus === 0 && r.streakBonus === 0, `[${mode}] câu ${i + 1} phải đúng ${POINTS[i]} điểm không thưởng: ${JSON.stringify({ p: r.points, b: r.base, t: r.timeBonus, s: r.streakBonus })}`);
  });
  const total = POINTS.reduce((a, b) => a + b, 0);
  check(flat.results.at(-1)?.score === total, `[${mode}] tổng điểm phải là ${total}: ${flat.results.at(-1)?.score}`);

  const norm = await play("normal", {}, mode);
  check(norm.joined?.flat === false, `[${mode}] joined.flat phải false ở phòng thường`);
  const r1 = norm.results[0], r4 = norm.results[3];
  check(r1 && r1.timeBonus > 0, `[${mode}] phòng thường câu 1 phải có thưởng thời gian: ${r1?.timeBonus}`);
  check(r4 && r4.streakBonus > 0, `[${mode}] phòng thường câu 4 phải có thưởng chuỗi: ${r4?.streakBonus}`);
  check(norm.results.at(-1)?.score > total, `[${mode}] phòng thường phải cao hơn điểm cố định (${norm.results.at(-1)?.score} > ${total})`);
}
// báo cáo lưu cài đặt để hiện nhãn "Điểm cố định"
await sleep(1500);
const list = (await (await fetch(`${HTTP}/api/sessions`, { headers: { authorization: `Bearer ${SECRET}` } })).json()).sessions;
const flatRows = list.filter((s) => s.title === "flat");
let sawFlat = false;
for (const s of flatRows.slice(0, 6)) {
  const rep = await (await fetch(`${HTTP}/api/sessions/${s.id}`, { headers: { authorization: `Bearer ${SECRET}` } })).json();
  if (rep.session.timeBonus === false && rep.session.streakBonus === false) { sawFlat = true; check(rep.players[0].score === POINTS.reduce((a, b) => a + b, 0), "báo cáo điểm cố định phải có tổng 400: " + rep.players[0].score); }
}
check(sawFlat, "báo cáo phải lưu timeBonus=false và streakBonus=false");
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Tất cả kiểm tra đạt");
process.exit(problems.length ? 1 : 0);

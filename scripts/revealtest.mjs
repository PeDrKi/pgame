// Thử tùy chọn hiển thị đáp án đúng (chế độ tự làm): now / end / never. Dùng: node scripts/revealtest.mjs [http://localhost:8787] (cần `npm run dev`).
import WebSocket from "ws";
import { who } from "./ident.mjs";
const HTTP = process.argv[2] ?? "http://localhost:8787";
const WS = HTTP.replace(/^http/, "ws");
const SECRET = process.env.HOST_SECRET ?? "dev-secret";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (o) => JSON.stringify(o);
const tok = () => Buffer.from(Array.from({ length: 24 }, () => Math.floor(Math.random() * 256))).toString("base64url");
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const open = (pin) => new Promise((res) => { const w = new WebSocket(`${WS}/ws/${pin}`); w.msgs = []; w.on("message", (d) => { const s = String(d); if (s !== "pong") w.msgs.push(JSON.parse(s)); }); w.on("error", () => {}); w.once("open", () => res(w)); });
const waitFor = async (w, pred, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const m = w.msgs.find(pred); if (m) return m; await sleep(25); } return null; };
const quiz = [
  { type: "single", prompt: "Câu 1 $x^2$", options: [{ id: "a", text: "Đúng" }, { id: "b", text: "Sai" }, { id: "c", text: "Sai 2" }], correct: ["a"], timeLimitSec: null, points: 100, explanation: "Giải thích 1" },
  { type: "single", prompt: "Câu 2", options: [{ id: "a", text: "X" }, { id: "b", text: "Y" }], correct: ["b"], timeLimitSec: null, points: 100, explanation: "Giải thích 2" },
];

async function run(mode) {
  const r = await fetch(`${HTTP}/api/rooms`, { method: "POST", headers: { authorization: `Bearer ${SECRET}`, "content-type": "application/json" }, body: J({ quiz, title: "reveal " + mode, settings: { mode: "self", reveal: mode, shuffleQuestions: false, shuffleOptions: false } }) });
  const { pin } = await r.json();
  const host = await open(pin); host.send(J({ type: "hostAuth", key: SECRET })); await waitFor(host, (m) => m.type === "hostReady");
  const token = tok(); let w = await open(pin); w.send(J({ type: "join", ...who("An"), token }));
  const joined = await waitFor(w, (m) => m.type === "joined"); check(joined?.showAns === mode, `[${mode}] joined.showAns = ${joined?.showAns}`);
  const other = await open(pin); other.send(J({ type: "join", ...who("Bo"), token: tok() })); await waitFor(other, (m) => m.type === "joined");
  host.send(J({ type: "start" })); await waitFor(w, (m) => m.type === "question");
  // Trước khi làm xong: xin xem lại phải bị từ chối
  w.send(J({ type: "review" })); const early = await waitFor(w, (m) => m.type === "review"); check(early && early.items === null, `[${mode}] xem lại bài trước khi xong phải bị từ chối`);
  // Câu 1: trả lời đúng
  w.msgs.length = 0; w.send(J({ type: "answer", pos: 0, response: ["a"], clientMs: 2000 }));
  const res = await waitFor(w, (m) => m.type === "result"); const rev = await waitFor(w, (m) => m.type === "reveal");
  if (mode === "now") {
    check(res.correct === true && res.points > 0 && typeof res.score === "number", "[now] phải thấy đúng/điểm");
    check(rev.correct.includes("a") && rev.explanation === "Giải thích 1", "[now] phải thấy đáp án đúng và giải thích");
  } else {
    check(res.hidden === true && res.answered === true, `[${mode}] result phải ẩn`);
    for (const k of ["correct", "points", "base", "timeBonus", "streakBonus", "streak", "score", "rank"]) check(!(k in res), `[${mode}] result lộ trường ${k}`);
    check(rev.hidden === true && rev.correct.length === 0 && rev.explanation === null, `[${mode}] reveal lộ đáp án`);
    check(!JSON.stringify(w.msgs).includes("Giải thích"), `[${mode}] lộ lời giải thích qua đường khác`);
  }
  // Nối lại giữa chừng (đang ở màn hình kết quả câu 1): không được lộ điểm/hạng/đáp án
  w.terminate(); await sleep(300); w = await open(pin); w.send(J({ type: "rejoin", token }));
  const rj = await waitFor(w, (m) => m.type === "rejoined");
  if (mode !== "now") {
    check(rj.score === 0 && rj.streak === 0 && rj.rank === 0, `[${mode}] rejoined lộ điểm/hạng: ${rj.score}/${rj.streak}/${rj.rank}`);
    check(rj.result?.hidden === true && rj.reveal?.hidden === true && rj.reveal.correct.length === 0, `[${mode}] rejoined lộ đáp án`);
    check(rj.showAns === mode, `[${mode}] rejoined.showAns = ${rj.showAns}`);
  } else check(rj.score > 0, "[now] rejoined phải có điểm");
  // Câu 2 rồi xong bài
  w.send(J({ type: "next", pos: 0 })); await waitFor(w, (m) => m.type === "question" && m.pos === 1);
  w.send(J({ type: "answer", pos: 1, response: ["a"], clientMs: 2000 })); await waitFor(w, (m) => m.type === "result" && m.pos === 1); await sleep(100);
  w.send(J({ type: "next", pos: 1 })); const done = await waitFor(w, (m) => m.type === "done");
  check(done && done.total === 2 && done.correct === 1 && done.score > 0, `[${mode}] tin done sai: ${J(done)}`);
  // Xem lại bài
  w.msgs.length = 0; w.send(J({ type: "review" })); const rv = await waitFor(w, (m) => m.type === "review");
  if (mode === "never") check(rv.items === null, "[never] không được xem lại");
  else {
    check(Array.isArray(rv.items) && rv.items.length === 2, `[${mode}] xem lại phải có 2 câu`);
    const [a, b] = rv.items ?? [];
    check(a?.correct.join() === "a" && a.ok === true && a.response?.join() === "a" && a.explanation === "Giải thích 1", `[${mode}] câu 1 xem lại sai: ${J(a)}`);
    check(b?.correct.join() === "b" && b.ok === false && b.response?.join() === "a" && b.explanation === "Giải thích 2", `[${mode}] câu 2 xem lại sai: ${J(b)}`);
  }
  // Người khác chưa làm xong không xem lại được bài của mình (không lộ đáp án qua kênh này)
  other.msgs.length = 0; other.send(J({ type: "review" })); const ro = await waitFor(other, (m) => m.type === "review"); check(ro.items === null, `[${mode}] người chưa xong xem lại được`);
  // Kết thúc phòng: người làm dở xem lại được phần đã làm (trừ never)
  host.send(J({ type: "end" })); await waitFor(other, (m) => m.type === "final"); other.msgs.length = 0; other.send(J({ type: "review" })); const rf = await waitFor(other, (m) => m.type === "review");
  check(mode === "never" ? rf.items === null : Array.isArray(rf.items) && rf.items.length === 0, `[${mode}] sau khi kết thúc, người làm 0 câu: ${J(rf)}`);
  for (const x of [host, w, other]) x.close();
  console.log(`  ${mode}: xong`);
}
for (const m of ["now", "end", "never"]) await run(m);
// Giá trị lạ → mặc định "now"; chế độ cả lớp bỏ qua tùy chọn
{
  const r = await fetch(`${HTTP}/api/rooms`, { method: "POST", headers: { authorization: `Bearer ${SECRET}`, "content-type": "application/json" }, body: J({ quiz, settings: { mode: "live", reveal: "never" } }) });
  const { pin } = await r.json(); const host = await open(pin); host.send(J({ type: "hostAuth", key: SECRET })); const hr = await waitFor(host, (m) => m.type === "hostReady");
  check(hr.showAns === "now", "chế độ cả lớp phải bỏ qua tùy chọn ẩn đáp án: " + hr.showAns);
}
console.log(problems.length ? "\nVấn đề:\n- " + problems.join("\n- ") : "\nTất cả kiểm tra đạt.");
process.exit(problems.length ? 1 : 0);

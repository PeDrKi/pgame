// Thử chế độ học sinh tự làm bài: N học sinh làm với tốc độ khác nhau, giảng viên theo dõi bảng, vào muộn, nối lại, hết giờ, bấm lặp.
// Dùng: node scripts/selftest.mjs [http://localhost:8787] [soNguoi]   (cần `npm run dev` đang chạy)
import WebSocket from "ws";
import { who } from "./ident.mjs";

const HTTP = process.argv[2] ?? "http://localhost:8787";
const WS = HTTP.replace(/^http/, "ws");
const N = Number(process.argv[3] ?? 70);
const SECRET = process.env.HOST_SECRET ?? "dev-secret";
const O4 = ["a", "b", "c", "d"].map((id, i) => ({ id, text: "P" + (i + 1) }));
const quiz = [
  { type: "single", prompt: "Câu 1", options: O4, correct: ["a"], timeLimitSec: 20, explanation: "Giải thích 1" },
  { type: "single", prompt: "Câu 2", options: O4.slice(0, 2), correct: ["b"], timeLimitSec: null },
  { type: "multi", prompt: "Câu 3", options: O4.slice(0, 3), correct: ["a", "c"], timeLimitSec: 10 },
  { type: "single", prompt: "Câu 4", options: O4, correct: ["d"], timeLimitSec: 30 },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const newToken = () => Buffer.from(Array.from({ length: 24 }, () => Math.floor(Math.random() * 256))).toString("base64url");
const problems = [];
const check = (c, m) => { if (!c) problems.push(m); };
const open = (pin) => new Promise((res, rej) => { const w = new WebSocket(`${WS}/ws/${pin}`); w.msgs = []; w.on("message", (d) => w.msgs.push(JSON.parse(d))); w.once("open", () => res(w)); w.once("error", rej); });
const last = (w, t) => [...w.msgs].reverse().find((m) => m.type === t);
const waitFor = async (w, pred, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const m = w.msgs.find(pred); if (m) return m; await sleep(40); } return null; };
const J = (o) => JSON.stringify(o);

const r = await fetch(`${HTTP}/api/rooms`, { method: "POST", headers: { authorization: `Bearer ${SECRET}`, "content-type": "application/json" }, body: J({ quiz, title: "Thử tự làm", settings: { mode: "self" } }) });
const { pin } = await r.json();
console.log(`Phòng ${pin} (tự làm), ${N} học sinh`);

const host = await open(pin); host.send(J({ type: "hostAuth", key: SECRET }));
const hr = await waitFor(host, (m) => m.type === "hostReady");
check(hr?.mode === "self" && hr?.prompts?.length === 4, "hostReady thiếu mode=self/prompts");

const players = [];
for (let i = 0; i < N; i++) {
  const w = await open(pin); const p = { w, i, token: newToken() };
  w.send(J({ type: "join", ...who(`HS${String(i).padStart(2, "0")}`), token: p.token }));
  await waitFor(w, (m) => m.type === "joined"); players.push(p);
}
await sleep(1200);
check(players.every((p) => !p.w.msgs.some((m) => m.type === "question")), "học sinh nhận câu hỏi trước khi bắt đầu");

host.send(J({ type: "start" }));
await Promise.all(players.map((p) => waitFor(p.w, (m) => m.type === "question", 6000)));
check(players.every((p) => last(p.w, "question")?.pos === 0), "không phải ai cũng nhận câu 1 khi bắt đầu");
check(!JSON.stringify(last(players[0].w, "question")).includes("correct"), "câu hỏi lộ đáp án đúng");

// --- Lệnh sai không được làm hỏng: đáp án sai pos, "next" trước khi trả lời, "timeup" sớm
const t = players[0];
t.w.send(J({ type: "answer", pos: 2, response: ["a"] }));
t.w.send(J({ type: "next", pos: 0 }));
t.w.send(J({ type: "timeup", pos: 0 }));
await sleep(500);
check(t.w.msgs.filter((m) => m.type === "question").length === 1, "next trước khi trả lời đã nhảy câu");
check(!t.w.msgs.some((m) => m.type === "reveal" || m.type === "result"), "timeup sớm hoặc đáp án sai pos đã lộ kết quả");

// --- Mỗi học sinh một tốc độ: mỗi người làm xong số câu khác nhau trước khi các bạn khác xong câu 1
const answerFor = (qi, i) => (qi === 0 ? ["a"] : qi === 1 ? ["b"] : qi === 2 ? ["a", "c"] : ["d"]); // đều đúng
async function doQuestion(p, qi, { wrong = false, dupNext = false } = {}) {
  const q = last(p.w, "question");
  if (q?.pos !== qi) throw new Error(`HS${p.i} đang ở câu ${q?.pos}, cần ${qi}`);
  const before = p.w.msgs.length;
  p.w.send(J({ type: "answer", pos: qi, response: wrong ? ["c"] : answerFor(qi, p.i), clientMs: 300 }));
  const res = await waitFor(p.w, (m) => m.type === "result" && m.pos === qi && p.w.msgs.indexOf(m) >= before, 5000);
  if (!res) throw new Error(`HS${p.i} không nhận kết quả câu ${qi}`);
  const rv = p.w.msgs.find((m, k) => k >= before && m.type === "reveal");
  check(rv && JSON.stringify(rv.correct) === JSON.stringify(quiz[qi].correct), `HS${p.i} câu ${qi}: thiếu/sai đáp án đúng`);
  check(res.correct === !wrong, `HS${p.i} câu ${qi}: đúng/sai không khớp`);
  p.w.send(J({ type: "next", pos: qi }));
  if (dupNext) { p.w.send(J({ type: "next", pos: qi })); p.w.send(J({ type: "next", pos: qi })); }
  return res;
}

// 1/3 lớp làm hết bài sớm, 1/3 làm tới câu 2, còn lại ở câu 1 -> bảng theo dõi phải phản ánh đúng
const fast = players.filter((p) => p.i % 3 === 0), mid = players.filter((p) => p.i % 3 === 1), slow = players.filter((p) => p.i % 3 === 2);
await Promise.all(fast.map(async (p) => { await doQuestion(p, 0, { dupNext: true }); await waitFor(p.w, (m) => m.type === "question" && m.pos === 1); await doQuestion(p, 1, { wrong: p.i % 2 === 0 }); await waitFor(p.w, (m) => m.type === "question" && m.pos === 2); await doQuestion(p, 2, { dupNext: true }); await waitFor(p.w, (m) => m.type === "question" && m.pos === 3); await doQuestion(p, 3); await waitFor(p.w, (m) => m.type === "done"); }));
await Promise.all(mid.map(async (p) => { await doQuestion(p, 0); await waitFor(p.w, (m) => m.type === "question" && m.pos === 1); await doQuestion(p, 1); }));
// "next" gửi lặp: có thể gửi lại cùng một câu nhưng không bao giờ nhảy cách câu, và mốc hết giờ (đồng hồ của server) không đổi
check(fast.every((p) => { const pos = p.w.msgs.filter((m) => m.type === "question").map((m) => m.pos); return pos.every((x, k) => k === 0 || x === pos[k - 1] || x === pos[k - 1] + 1) && Math.max(...pos) === 3; }), "next gửi lặp làm nhảy cách câu");
check(fast.every((p) => new Set(p.w.msgs.filter((m) => m.type === "question" && m.pos === 3).map((m) => m.endsAt)).size === 1 && new Set(p.w.msgs.filter((m) => m.type === "question" && m.pos === 2).map((m) => m.endsAt)).size === 1), "next gửi lặp làm đồng hồ câu hỏi bị đặt lại");
check(fast.every((p) => last(p.w, "done")?.total === 4 && last(p.w, "done")?.correct >= 3), "tin hoàn thành sai");
await sleep(2600); // bảng theo dõi cập nhật tối đa mỗi 2 giây
const dash = last(host, "dash");
console.log(`Bảng: ${dash.finished}/${dash.count} xong, ${dash.connected} đang kết nối; mỗi câu: ${dash.perQ.map((q) => `${q.correct}/${q.answered}`).join(", ")}`);
check(dash.count === N && dash.finished === fast.length, `bảng: số người xong ${dash.finished} ≠ ${fast.length}`);
const row = (p) => dash.rows.find((x) => x.nick === `HS${String(p.i).padStart(2, "0")}`);
check(fast.every((p) => row(p).stage === "done" && row(p).completed === 4), "bảng: người đã xong chưa ghi 'done'");
check(mid.every((p) => row(p).completed === 1 || row(p).completed === 2), "bảng: tiến độ nhóm giữa sai");
check(slow.every((p) => row(p).q === 0 && row(p).completed === 0), "bảng: nhóm chậm phải ở câu 1");
check(dash.perQ[0].answered === fast.length + mid.length, "bảng: số người làm câu 1 sai");

// --- Nối lại giữa chừng: đang làm (slow, chưa trả lời) / đã xem kết quả (mid) / đã xong (fast)
async function reconnect(p) { p.w.close(); await sleep(150); p.w = await open(pin); p.w.send(J({ type: "rejoin", token: p.token })); return waitFor(p.w, (m) => m.type === "rejoined"); }
const rj1 = await reconnect(slow[0]);
check(rj1.stage === "answering" && rj1.question?.pos === 0 && rj1.reveal === null, `nối lại đang làm: ${rj1.stage}`);
check(rj1.question.endsAt > Date.now() - 2000, "nối lại: mốc hết giờ phải giữ nguyên theo server");
const rj2 = await reconnect(mid[0]);
check(["feedback", "answering"].includes(rj2.stage) && rj2.question, `nối lại nhóm giữa: ${rj2.stage}`);
if (rj2.stage === "feedback") check(rj2.reveal?.correct && rj2.result, "nối lại xem kết quả: thiếu đáp án/điểm");
const rj3 = await reconnect(fast[0]);
check(rj3.stage === "done" && rj3.done?.total === 4, `nối lại người đã xong: ${rj3.stage}`);

// --- Vào muộn: được giao câu 1 ngay
const late = { w: await open(pin), i: 900, token: newToken() };
late.w.send(J({ type: "join", ...who("VaoMuon"), token: late.token }));
await waitFor(late.w, (m) => m.type === "joined");
const lq = await waitFor(late.w, (m) => m.type === "question");
check(lq?.pos === 0, "vào muộn không nhận câu 1");
players.push(late);

// --- Hết giờ: slow[1] không trả lời câu 1; timeup sớm bị từ chối, sau khi hết giờ thì nhận kết quả "không trả lời"
// (câu 1 giới hạn 20 giây: HS đã nhận câu từ lúc bắt đầu, nên đợi cho đủ)
const to = slow[1];
const elapsed = Date.now() - (to.w.msgs.find((m) => m.type === "question").endsAt - 20000);
const wait = Math.max(0, 20000 - elapsed + 400);
console.log(`Chờ ${Math.round(wait / 1000)} giây cho hết giờ câu 1…`);
await sleep(wait);
to.w.send(J({ type: "timeup", pos: 0 }));
const tr = await waitFor(to.w, (m) => m.type === "result" && m.pos === 0, 4000);
check(tr && tr.answered === false && tr.points === 0, "hết giờ: không nhận kết quả 'không trả lời'");
to.w.send(J({ type: "answer", pos: 0, response: ["a"] }));
await sleep(400);
check(last(to.w, "late")?.pos === 0, "đáp án sau khi hết giờ không bị từ chối");
to.w.send(J({ type: "next", pos: 0 }));
check(!!(await waitFor(to.w, (m) => m.type === "question" && m.pos === 1)), "sau khi hết giờ vẫn phải sang được câu sau");

// --- Kết thúc: ai cũng nhận hạng riêng
host.send(J({ type: "end" }));
await Promise.all(players.map((p) => waitFor(p.w, (m) => m.type === "final", 5000)));
check(players.every((p) => { const f = last(p.w, "final"); return f && typeof f.rank === "number" && typeof f.score === "number"; }), "không phải ai cũng nhận 'final' kèm hạng/điểm");
const ranks = players.map((p) => last(p.w, "final")?.rank).sort((a, b) => a - b);
check(ranks.every((x, i) => x === i + 1), "hạng cuối phải là 1..N không trùng");

// --- Báo cáo D1
await sleep(2000);
const auth = { authorization: `Bearer ${SECRET}` };
const list = await (await fetch(`${HTTP}/api/sessions`, { headers: auth })).json();
const mine = list.sessions?.find((x) => x.pin === pin);
check(!!mine, "buổi tự làm chưa được ghi vào D1");
if (mine) {
  const rep = await (await fetch(`${HTTP}/api/sessions/${mine.id}`, { headers: auth })).json();
  console.log(`Báo cáo: ${rep.session.playerCount} người, ${rep.session.playedCount} câu; đúng mỗi câu: ${rep.questions.map((q) => q.pctCorrect + "%").join(", ")}`);
  check(rep.session.playerCount === N + 1, `báo cáo thiếu người (${rep.session.playerCount}/${N + 1})`);
  check(rep.session.playedCount === 4, "báo cáo: số câu đã chơi phải là 4");
  check(rep.players.every((p) => p.answers.reduce((a, x) => a + (x?.p ?? 0), 0) === p.score), "báo cáo: tổng điểm từng câu không khớp tổng điểm");
  check(rep.players[0].rank === 1 && rep.players[0].score === Math.max(...rep.players.map((p) => p.score)), "báo cáo: hạng 1 sai");
  const q1 = rep.questions[0];
  check(q1.answered === fast.length + mid.length, `báo cáo: số người làm câu 1 ${q1.answered}`);
}
players.forEach((p) => p.w.close()); host.close();
console.log(problems.length ? "Vấn đề:\n- " + problems.join("\n- ") : "Tất cả kiểm tra đạt.");
process.exit(problems.length ? 1 : 0);

// Kiểm tra xếp hạng: điểm cao hơn xếp trên; bằng điểm thì ít thời gian hơn xếp trên; bằng cả hai thì theo tên.
// Tắt thưởng thời gian và thưởng chuỗi để điểm bằng nhau chính xác. Chạy cả hai chế độ.
import WebSocket from "ws";
import { who } from "./ident.mjs";
const HTTP = process.argv[2] ?? "http://localhost:8787";
const WS = HTTP.replace(/^http/, "ws");
const SECRET = process.env.HOST_SECRET ?? "dev-secret";
const O = [{ id: "a", text: "1" }, { id: "b", text: "2" }];
const quiz = [
  { prompt: "Q1", options: O, correct: ["a"], timeLimitSec: 20 },
  { prompt: "Q2", options: O, correct: ["a"], timeLimitSec: 20 },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (o) => JSON.stringify(o);
const tok = (s) => Buffer.from(s.padEnd(24, "x")).toString("base64url").slice(0, 32);
const problems = [];
const check = (c, m) => { if (!c) problems.push(m); };
const open = (pin) => new Promise((res) => { const w = new WebSocket(`${WS}/ws/${pin}`); w.msgs = []; w.on("message", (d) => w.msgs.push(JSON.parse(d))); w.on("open", () => res(w)); });
const last = (w, t) => [...w.msgs].reverse().find((m) => m.type === t);
const waitFor = async (w, pred, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const m = w.msgs.find(pred); if (m) return m; await sleep(40); } return null; };

// Người chơi (đúng cả 2 câu, cùng điểm): Zed trả lời nhanh, Amy chậm hơn 2 giây ở mỗi câu, Bob nhanh nhất nhưng sai câu 2 (điểm thấp hơn), Cat không trả lời gì.
// Nếu chỉ xếp theo tên thì Amy sẽ đứng trước Zed; xếp đúng thì Zed trước Amy.
async function run(mode) {
  const r = await fetch(`${HTTP}/api/rooms`, { method: "POST", headers: { authorization: `Bearer ${SECRET}`, "content-type": "application/json" }, body: J({ quiz, title: `Xếp hạng ${mode}`, settings: { mode, timeBonus: false, streakBonus: false } }) });
  const { pin } = await r.json();
  const host = await open(pin); host.send(J({ type: "hostAuth", key: SECRET }));
  const names = ["Zed", "Amy", "Bob", "Cat"];
  const P = {};
  for (const n of names) { const w = await open(pin); w.send(J({ type: "join", ...who(n), token: tok("tk" + n + mode) })); P[n] = w; }
  await sleep(1500);
  host.send(J({ type: "start" }));
  await Promise.all(names.map((n) => waitFor(P[n], (m) => m.type === "question")));
  const ans = (n, pos, resp) => P[n].send(J({ type: "answer", pos, response: resp }));
  const answerAll = async (pos) => {
    await sleep(500); ans("Bob", pos, pos === 1 ? ["b"] : ["a"]);
    await sleep(500); ans("Zed", pos, ["a"]);
    await sleep(2000); ans("Amy", pos, ["a"]);
    await sleep(500);
  };
  if (mode === "live") {
    await answerAll(0);
    host.send(J({ type: "skip", pos: 0 })); await sleep(800);
    host.send(J({ type: "next", pos: 0 })); await Promise.all(names.map((n) => waitFor(P[n], (m) => m.type === "question" && m.pos === 1)));
    await answerAll(1);
    host.send(J({ type: "skip", pos: 1 })); await sleep(800);
    host.send(J({ type: "next", pos: 1 }));
  } else {
    for (const pos of [0, 1]) {
      await answerAll(pos);
      for (const n of ["Zed", "Amy", "Bob"]) P[n].send(J({ type: "next", pos }));
      await sleep(600);
    }
    host.send(J({ type: "end" }));
  }
  await Promise.all(names.map((n) => waitFor(P[n], (m) => m.type === "final")));
  const rank = Object.fromEntries(names.map((n) => [n, last(P[n], "final")?.rank]));
  const score = Object.fromEntries(names.map((n) => [n, last(P[n], "final")?.score]));
  console.log(`[${mode}] hạng:`, rank, "điểm:", score);
  check(score.Zed === score.Amy && score.Zed === 200, `[${mode}] Zed và Amy phải bằng điểm (200): ${score.Zed}/${score.Amy}`);
  check(rank.Zed === 1 && rank.Amy === 2, `[${mode}] bằng điểm: Zed (nhanh hơn) phải trên Amy, nhận Zed=${rank.Zed} Amy=${rank.Amy}`);
  check(rank.Bob === 3 && rank.Cat === 4, `[${mode}] Bob (sai 1 câu) hạng 3, Cat (0 điểm) hạng 4, nhận ${rank.Bob}/${rank.Cat}`);
  // Báo cáo: thứ tự và thời gian
  await sleep(2000);
  const list = await (await fetch(`${HTTP}/api/sessions`, { headers: { authorization: `Bearer ${SECRET}` } })).json();
  const ses = list.sessions.find((x) => x.pin === pin);
  check(!!ses, `[${mode}] không có báo cáo`);
  if (ses) {
    const rep = await (await fetch(`${HTTP}/api/sessions/${ses.id}`, { headers: { authorization: `Bearer ${SECRET}` } })).json();
    console.log(`[${mode}] báo cáo:`, rep.players.map((p) => `${p.rank}.${p.nickname} ${p.score}đ ${p.timeSec}s`).join(" | "));
    check(rep.players.map((p) => p.nickname).join() === "Zed,Amy,Bob,Cat", `[${mode}] thứ tự báo cáo sai: ${rep.players.map((p) => p.nickname)}`);
    const z = rep.players[0], a = rep.players[1], c = rep.players[3];
    check(z.timeSec > 0 && z.timeSec < a.timeSec, `[${mode}] thời gian Zed (${z.timeSec}) phải nhỏ hơn Amy (${a.timeSec})`);
    check(a.timeSec - z.timeSec >= 3, `[${mode}] chênh lệch thời gian phải ≈ 4 giây (2 câu × 2 giây): ${a.timeSec - z.timeSec}`);
    // Cả lớp cùng làm: câu bỏ trống tính đủ giới hạn (2 × 20 giây). Tự làm: câu đang làm dở lúc giảng viên kết thúc chưa hết giờ nên không bị tính.
    if (mode === "live") check(c.timeSec >= 40, `[live] Cat bỏ cả 2 câu phải bị tính đủ 40 giây giới hạn, nhận ${c.timeSec}`);
  }
  Object.values(P).forEach((w) => w.close()); host.close();
}
await run("live");
await run("self");
console.log(problems.length ? "Vấn đề:\n- " + problems.join("\n- ") : "Tất cả kiểm tra đạt.");
process.exit(problems.length ? 1 : 0);

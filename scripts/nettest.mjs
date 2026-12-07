// Thử bù thời gian khi rớt mạng (chế độ tự làm). Dùng: node scripts/nettest.mjs [http://localhost:8787]  (cần `npm run dev`). Mất khoảng 30 giây.
import WebSocket from "ws";
import { who } from "./ident.mjs";
const HTTP = process.argv[2] ?? "http://localhost:8787";
const WS = HTTP.replace(/^http/, "ws");
const SECRET = process.env.HOST_SECRET ?? "dev-secret";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (o) => JSON.stringify(o);
const newToken = () => Buffer.from(Array.from({ length: 24 }, () => Math.floor(Math.random() * 256))).toString("base64url");
const problems = [];
const check = (c, m) => { if (!c) problems.push(m); };
const open = (pin) => new Promise((res, rej) => { const w = new WebSocket(`${WS}/ws/${pin}`); w.msgs = []; w.on("message", (d) => { const s = String(d); if (s !== "pong") w.msgs.push(JSON.parse(s)); }); w.once("open", () => res(w)); w.once("error", rej); });
const waitFor = async (w, pred, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const m = w.msgs.find(pred); if (m) return m; await sleep(25); } return null; };
const q = (sec) => ({ type: "single", prompt: "Câu 1", options: [{ id: "a", text: "Đúng" }, { id: "b", text: "Sai" }, { id: "c", text: "Sai 2" }], correct: ["a"], timeLimitSec: sec, points: 100 });

async function room(limit, names, mode = "self") {
  const r = await fetch(`${HTTP}/api/rooms`, { method: "POST", headers: { authorization: `Bearer ${SECRET}`, "content-type": "application/json" }, body: J({ quiz: [q(limit), { ...q(limit), prompt: "Câu 2" }], title: "Mất mạng", settings: { mode, shuffleQuestions: false, shuffleOptions: false } }) });
  const { pin } = await r.json();
  const host = await open(pin); host.send(J({ type: "hostAuth", key: SECRET })); await waitFor(host, (m) => m.type === "hostReady");
  const ps = [];
  for (const nick of names) { const w = await open(pin); const p = { w, nick, token: newToken() }; w.send(J({ type: "join", ...who(nick), token: p.token })); await waitFor(w, (m) => m.type === "joined"); ps.push(p); }
  host.send(J({ type: "start" }));
  for (const p of ps) p.q = await waitFor(p.w, (m) => m.type === "question");
  return { pin, host, ps };
}
const rejoin = async (pin, p) => { p.w = await open(pin); p.w.send(J({ type: "rejoin", token: p.token })); return waitFor(p.w, (m) => m.type === "rejoined"); };
const row = (host, nick) => [...host.msgs].reverse().find((m) => m.type === "dash")?.rows.find((r) => r.nick === nick);

// ---- Phòng 1: câu 30 giây, nhiều tình huống chạy song song ----
const R1 = await room(30, ["blip", "gap6", "answered", "cap", "halfopen"]);
const by = (n) => R1.ps.find((p) => p.nick === n);
await sleep(2000);
const t0 = Date.now();
const scenarios = {
  // 1) rớt 1 giây: không bù
  blip: async () => { const p = by("blip"); p.w.terminate(); await sleep(1000); const rj = await rejoin(R1.pin, p); check(!rj.comp, "rớt 1 giây mà vẫn được bù: " + rj.comp); },
  // 2) rớt 6 giây: được bù khoảng 6 giây, hạn chót lùi tương ứng
  gap6: async () => { const p = by("gap6"); const before = p.q.endsAt; p.w.terminate(); await sleep(6000); const rj = await rejoin(R1.pin, p);
    console.log(`  gap6: bù ${rj.comp} ms, hạn chót lùi ${rj.question.endsAt - before} ms`);
    check(rj.comp >= 5500 && rj.comp <= 7500, "rớt 6 giây: số bù không hợp lý " + rj.comp);
    check(Math.abs(rj.question.endsAt - before - rj.comp) < 50, "hạn chót không lùi đúng số được bù");
    check(rj.question.endsAt > rj.question.serverNow + 20000, "sau khi bù, thời gian còn lại phải gần như đầy đủ"); },
  // 3) đã trả lời xong rồi mới rớt: không bù, nhưng vẫn ghi nhận lần mất kết nối
  answered: async () => { const p = by("answered"); p.w.send(J({ type: "answer", pos: 0, response: ["a"], clientMs: 1500 })); await waitFor(p.w, (m) => m.type === "result"); p.w.terminate(); await sleep(3000); const rj = await rejoin(R1.pin, p); check(!rj.comp, "đã trả lời mà vẫn được bù"); },
  // 4) rớt 20 giây: bù tối đa 15 giây mỗi câu
  cap: async () => { const p = by("cap"); p.w.terminate(); await sleep(20000); const rj = await rejoin(R1.pin, p); console.log(`  cap: bù ${rj.comp} ms`); check(rj.comp === 15000, "mức bù tối đa mỗi câu phải là 15000, đang là " + rj.comp); },
  // 5) kết nối "treo": máy khách im lặng nhưng server chưa biết kết nối đã chết
  halfopen: async () => { const p = by("halfopen"); const old = p.w; old.send("ping"); await sleep(12500); // im lặng ~12 giây, không đóng
    const before = p.q.endsAt; const nw = await open(R1.pin); nw.send(J({ type: "rejoin", token: p.token })); const rj = await waitFor(nw, (m) => m.type === "rejoined"); p.w = nw;
    console.log(`  halfopen: bù ${rj.comp} ms; kết nối cũ ${old.readyState === 1 ? "còn mở" : "đã đóng"}`);
    check(rj.comp >= 4000 && rj.comp <= 9500, "kết nối treo: số bù không hợp lý " + rj.comp);
    check(Math.abs(rj.question.endsAt - before - rj.comp) < 50, "kết nối treo: hạn chót không lùi đúng"); },
};
await Promise.all(Object.values(scenarios).map((f) => f()));
console.log(`phòng 1 xong sau ${Math.round((Date.now() - t0) / 1000)}s`);
await sleep(2600); // bảng theo dõi cập nhật tối đa mỗi 2 giây
const d = (n) => row(R1.host, n);
check(!d("blip")?.offN, "dòng blip: không được tính là mất kết nối");
check(d("gap6")?.offN === 1 && d("gap6").offSec >= 5 && d("gap6").offSec <= 8, "bảng: gap6 " + J(d("gap6")));
check(d("answered")?.offN === 1, "bảng: answered " + J(d("answered")));
check(d("cap")?.offN === 1 && d("cap").offSec >= 19, "bảng: cap " + J(d("cap")));
// sang câu 2: mức bù của câu mới tính lại từ 0 (mỗi câu tối đa 15 giây)
{
  const p = by("cap"); p.w.send(J({ type: "answer", pos: 0, response: ["a"], clientMs: 2000 })); await waitFor(p.w, (m) => m.type === "result");
  p.w.send(J({ type: "next", pos: 0 })); const q2 = await waitFor(p.w, (m) => m.type === "question" && m.pos === 1);
  p.w.terminate(); await sleep(4000); const rj = await rejoin(R1.pin, p); console.log(`  câu 2: bù ${rj.comp} ms`);
  check(q2 && rj.comp >= 3500 && rj.comp <= 5500, "câu 2 phải được bù lại từ đầu: " + rj.comp);
}

// ---- Phòng 2: câu 10 giây, rớt 8 giây rồi vẫn trả lời được sau hạn chót gốc ----
{
  const R2 = await room(10, ["late"]);
  const p = R2.ps[0]; await sleep(1000);
  p.w.terminate(); await sleep(8000); const rj = await rejoin(R2.pin, p);
  check(rj.comp > 6500, "phòng 2: bù " + rj.comp);
  await sleep(5000); // đến giây thứ ~14: đã quá hạn chót gốc (10s + 2s ân hạn)
  const b = p.w.msgs.length; p.w.send(J({ type: "answer", pos: 0, response: ["a"], clientMs: 3000 }));
  const res = await waitFor(p.w, (m) => m.type === "result" && p.w.msgs.indexOf(m) >= b);
  console.log("  phòng 2: trả lời sau hạn chót gốc →", res ? `correct=${res.correct} points=${res.points}` : "không có kết quả");
  check(res?.correct === true && res.points > 0, "đã được bù giờ nhưng đáp án sau hạn chót gốc vẫn bị từ chối");
}
// ---- Phòng 3: chế độ cả lớp không bù ----
{
  const R3 = await room(30, ["live"], "live");
  const p = R3.ps[0]; p.w.terminate(); await sleep(3000); const rj = await rejoin(R3.pin, p);
  check(!rj.comp, "chế độ cả lớp không được bù giờ");
}
console.log(problems.length ? "\nVấn đề:\n- " + problems.join("\n- ") : "\nTất cả kiểm tra đạt.");
process.exit(problems.length ? 1 : 0);

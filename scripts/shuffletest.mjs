// Thử đảo thứ tự câu hỏi / đáp án và các tín hiệu chống gian lận (cả hai chế độ).
// Dùng: node scripts/shuffletest.mjs [http://localhost:8787] [soNguoi]   (cần `npm run dev` đang chạy)
import WebSocket from "ws";
import { who } from "./ident.mjs";

const HTTP = process.argv[2] ?? "http://localhost:8787";
const WS = HTTP.replace(/^http/, "ws");
const N = Number(process.argv[3] ?? 30);
const SECRET = process.env.HOST_SECRET ?? "dev-secret";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (o) => JSON.stringify(o);
const newToken = () => Buffer.from(Array.from({ length: 24 }, () => Math.floor(Math.random() * 256))).toString("base64url");
const problems = [];
const check = (c, m) => { if (!c) problems.push(m); };
const open = (pin) => new Promise((res, rej) => { const w = new WebSocket(`${WS}/ws/${pin}`); w.msgs = []; w.on("message", (d) => w.msgs.push(JSON.parse(d))); w.once("open", () => res(w)); w.once("error", rej); });
const last = (w, t) => [...w.msgs].reverse().find((m) => m.type === t);
const waitFor = async (w, pred, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const m = w.msgs.find(pred); if (m) return m; await sleep(30); } return null; };

// Đề: 8 câu. Mỗi câu thường có đáp án đúng ghi "ĐÚNG <số câu>", câu 6 là "Tất cả các ý trên", câu 7 là Đúng/Sai.
const normal = (k) => ({ type: "single", prompt: `Câu số ${k}`, options: [["a", `SAI1-${k}`], ["b", `ĐÚNG-${k}`], ["c", `SAI2-${k}`], ["d", `SAI3-${k}`]].map(([id, text]) => ({ id, text })), correct: ["b"], timeLimitSec: 30, points: 100 });
const quiz = [1, 2, 3, 4, 5].map(normal);
quiz.push({ type: "single", prompt: "Câu số 6", options: [["a", "Một"], ["b", "Hai"], ["c", "Ba"], ["d", "Tất cả các ý trên"]].map(([id, text]) => ({ id, text })), correct: ["d"], timeLimitSec: 30, points: 100 });
quiz.push({ type: "single", prompt: "Câu số 7", options: [{ id: "a", text: "Đúng" }, { id: "b", text: "Sai" }], correct: ["a"], timeLimitSec: 30, points: 100 });
quiz.push({ type: "multi", prompt: "Câu số 8", options: [["a", "ĐÚNG-8x"], ["b", "SAI-8"], ["c", "ĐÚNG-8y"], ["d", "SAI-8z"]].map(([id, text]) => ({ id, text })), correct: ["a", "c"], timeLimitSec: 30, points: 100 });
const isRightText = (t) => t.startsWith("ĐÚNG") || t === "Tất cả các ý trên" || t === "Đúng";
const origOrder = (q) => q.options.map((o) => o.text).join("|");
const byPrompt = new Map(quiz.map((q) => [q.prompt, q]));

async function room(settings) {
  const r = await fetch(`${HTTP}/api/rooms`, { method: "POST", headers: { authorization: `Bearer ${SECRET}`, "content-type": "application/json" }, body: J({ quiz, title: "Thử đảo", settings }) });
  const { pin } = await r.json();
  const host = await open(pin); host.send(J({ type: "hostAuth", key: SECRET }));
  const hr = await waitFor(host, (m) => m.type === "hostReady");
  const players = [];
  for (let i = 0; i < N; i++) {
    const w = await open(pin); const p = { w, i, token: newToken(), seen: [] };
    w.send(J({ type: "join", ...who(`HS${String(i).padStart(2, "0")}`), token: p.token }));
    const j = await waitFor(w, (m) => m.type === "joined"); p.joined = j; players.push(p);
  }
  return { pin, host, hr, players };
}

/** Đáp án đúng theo NỘI DUNG (id giữ nguyên, chỉ vị trí khác). */
const correctIds = (q) => q.options.filter((o) => isRightText(o.text)).map((o) => o.id);

/** Làm một câu tự làm: ghi lại thứ tự đã thấy, trả lời đúng. */
async function doSelfStep(p, step, { fastMs = 300, q: given = null } = {}) {
  const q = given ?? await waitFor(p.w, (m) => m.type === "question" && m.pos === step);
  if (!q) throw new Error(`HS${p.i} không nhận câu bước ${step}; nhận: ${p.w.msgs.map((m) => m.type + (m.pos ?? "")).join(",")}`);
  check(!JSON.stringify(q).includes("correct"), "câu hỏi lộ đáp án");
  p.seen.push({ prompt: q.prompt, opts: q.options.map((o) => o.text).join("|"), ids: q.options.map((o) => o.id).join("") });
  const before = p.w.msgs.length;
  p.w.send(J({ type: "answer", pos: step, response: correctIds(q), clientMs: fastMs }));
  const res = await waitFor(p.w, (m) => m.type === "result" && p.w.msgs.indexOf(m) >= before, 5000);
  check(res?.correct === true, `HS${p.i} bước ${step} (${q.prompt}) chấm sai: ${JSON.stringify(res)}`);
  p.w.send(J({ type: "next", pos: step }));
}

// ======================= 1) TỰ LÀM, bật đảo câu + đảo đáp án + theo dõi =======================
{
  const { pin, host, hr, players } = await room({ mode: "self", shuffleQuestions: true, shuffleOptions: true, trackAway: true });
  console.log(`[tự làm] phòng ${pin}, ${N} học sinh`);
  check(hr.shuffleQ === true && hr.shuffleO === true && hr.track === true, "hostReady thiếu cờ đảo/theo dõi");
  check(players.every((p) => p.joined.track === true), "joined thiếu track");
  host.send(J({ type: "start" }));
  await Promise.all(players.map(async (p) => { for (let k = 0; k < quiz.length; k++) await doSelfStep(p, k); }));
  await Promise.all(players.map((p) => waitFor(p.w, (m) => m.type === "done")));

  const orders = new Set(players.map((p) => p.seen.map((s) => s.prompt).join(">")));
  console.log(`  ${orders.size}/${N} thứ tự câu hỏi khác nhau`);
  check(orders.size >= Math.floor(N * 0.8), `thứ tự câu hỏi ít khác nhau: ${orders.size}/${N}`);
  check(players.every((p) => new Set(p.seen.map((s) => s.prompt)).size === quiz.length), "có người thiếu/trùng câu");
  check(players.every((p) => p.seen.length === quiz.length), "có người làm không đủ câu");
  check(players.some((p) => p.seen[0].prompt !== "Câu số 1"), "tất cả đều bắt đầu từ câu 1 (không đảo)");
  const optOrders = new Set(players.map((p) => p.seen.find((s) => s.prompt === "Câu số 3").opts));
  console.log(`  câu 3: ${optOrders.size}/24 thứ tự đáp án khác nhau`);
  check(optOrders.size >= 8, `thứ tự đáp án ít khác nhau: ${optOrders.size}`);
  // câu "Tất cả các ý trên" và Đúng/Sai: giữ nguyên thứ tự
  check(new Set(players.map((p) => p.seen.find((s) => s.prompt === "Câu số 6").opts)).size === 1, "câu 'Tất cả các ý trên' bị đảo đáp án");
  check(players.every((p) => p.seen.find((s) => s.prompt === "Câu số 6").opts === origOrder(byPrompt.get("Câu số 6"))), "câu 6 không giữ thứ tự gốc");
  check(players.every((p) => p.seen.find((s) => s.prompt === "Câu số 7").opts === "Đúng|Sai"), "câu Đúng/Sai bị đảo");
  const done = players.map((p) => last(p.w, "done"));
  check(done.every((d) => d.correct === quiz.length && d.score >= 100 * quiz.length), "điểm / số câu đúng sai sau khi đảo: " + JSON.stringify(done[0]));

  // Nối lại: cùng thứ tự câu và đáp án đã thấy (dùng người 0, làm lại trên phòng mới bên dưới)
}

// ======================= 2) TỰ LÀM: nối lại giữa chừng giữ đúng bố cục + rời màn hình + trả lời nhanh =======================
{
  const { pin, host, players } = await room({ mode: "self", shuffleQuestions: true, shuffleOptions: true, trackAway: true });
  host.send(J({ type: "start" }));
  const p = players[0];
  await doSelfStep(p, 0); await doSelfStep(p, 1);
  const q2 = await waitFor(p.w, (m) => m.type === "question" && m.pos === 2);
  const before = JSON.stringify({ prompt: q2.prompt, o: q2.options.map((o) => o.id) });
  let rjQ = null;
  for (let t = 0; t < 3; t++) { // nối lại 3 lần, mỗi lần phải thấy đúng câu và đúng bố cục
    p.w.close(); await sleep(120); p.w = await open(pin); p.w.send(J({ type: "rejoin", token: p.token }));
    const rj = await waitFor(p.w, (m) => m.type === "rejoined");
    check(JSON.stringify({ prompt: rj.question.prompt, o: rj.question.options.map((o) => o.id) }) === before, "nối lại: đổi câu hoặc đổi thứ tự đáp án");
    check(rj.track === true, "rejoined thiếu track");
    rjQ = rj.question;
  }
  // rời màn hình 2 lần (6 giây và 3 giây), 1 lần quá ngắn (500 ms) không tính
  p.w.send(J({ type: "away", ms: 6000 })); p.w.send(J({ type: "away", ms: 3000 })); p.w.send(J({ type: "away", ms: 500 }));
  await sleep(300);
  // trả lời đúng trong 300 ms => "quá nhanh" (server đo thời gian thật nên phải đợi tối thiểu rất ngắn: dùng ngay)
  await doSelfStep(p, 2, { fastMs: 50, q: rjQ });
  await sleep(1500);
  const dash = last(host, "dash"); const row = dash.rows.find((r) => r.nick === "HS00");
  console.log(`  bảng: away=${row.away} (${row.awaySec}s) fast=${row.fast}`);
  check(row.away === 2 && row.awaySec === 9, `bảng: số lần rời sai ${JSON.stringify(row)}`);
  check(row.fast >= 1, "bảng: không đếm câu đúng quá nhanh");
  // hoàn thành rồi kết thúc, kiểm tra báo cáo trong D1
  for (let k = 3; k < quiz.length; k++) await doSelfStep(p, k, { fastMs: 2000 });
  host.send(J({ type: "end" }));
  await waitFor(host, (m) => m.type === "final");
  await sleep(2500);
  const list = await (await fetch(`${HTTP}/api/sessions`, { headers: { authorization: `Bearer ${SECRET}` } })).json();
  const ses = list.sessions.find((s) => s.pin === pin);
  check(!!ses, "báo cáo chưa được lưu");
  if (ses) {
    const rep = await (await fetch(`${HTTP}/api/sessions/${ses.id}`, { headers: { authorization: `Bearer ${SECRET}` } })).json();
    const rp = rep.players.find((x) => x.nickname === "HS00");
    console.log(`  báo cáo: away=${rp.awayCount} (${rp.awaySec}s) ở câu ${JSON.stringify(rp.awayQs)}, fast=${rp.fastCount}, settings=${rep.session.shuffleQuestions}/${rep.session.shuffleOptions}/${rep.session.trackAway}`);
    check(rp.awayCount === 2 && rp.awaySec === 9 && rp.awayQs.length === 1, "báo cáo: thiếu số lần rời màn hình");
    check(rp.fastCount >= 1, "báo cáo: thiếu số câu quá nhanh");
    check(rep.session.shuffleQuestions && rep.session.shuffleOptions && rep.session.trackAway, "báo cáo: thiếu cấu hình chống gian lận");
    check(rep.questions.length === quiz.length, `báo cáo: số câu ${rep.questions.length}`);
    // thống kê theo câu GỐC: người này trả lời đúng cả 8 câu => mỗi câu đúng 1 người (trên tổng N người chơi)
    check(rep.questions.every((q) => q.correctCount === 1 && q.answered === 1), "báo cáo: thống kê từng câu sai khi đảo: " + JSON.stringify(rep.questions.map((q) => [q.position, q.correctCount, q.answered])));
    check(rp.correctCount === quiz.length && rp.unanswered === 0, "báo cáo: số câu đúng của người chơi sai");
    const other = rep.players.find((x) => x.nickname === "HS05");
    check(other.unanswered === quiz.length, "báo cáo: người chưa làm phải là 'chưa trả lời' cả đề");
  }
}

// ======================= 3) CẢ LỚP CÙNG LÀM, bật đảo =======================
{
  const { pin, host, hr, players } = await room({ mode: "live", shuffleQuestions: true, shuffleOptions: true, trackAway: true });
  console.log(`[cả lớp] phòng ${pin}`);
  host.send(J({ type: "start" }));
  const prompts = [];
  const optsByPlayer = [];
  for (let k = 0; k < quiz.length; k++) {
    const qs = await Promise.all(players.map((p) => waitFor(p.w, (m) => m.type === "question" && m.pos === k)));
    const hq = await waitFor(host, (m) => m.type === "question" && m.pos === k);
    check(qs.every((q) => q && q.prompt === qs[0].prompt), `câu ${k}: học sinh thấy câu khác nhau`);
    check(hq.prompt === qs[0].prompt, `câu ${k}: giảng viên và học sinh thấy câu khác nhau`);
    prompts.push(qs[0].prompt);
    const orig = byPrompt.get(hq.prompt);
    check(origOrder({ options: hq.options }) === origOrder(orig), `câu ${k}: giảng viên phải thấy thứ tự đáp án gốc`);
    optsByPlayer.push(new Set(qs.map((q) => q.options.map((o) => o.text).join("|"))).size);
    // một nửa lớp trả lời bằng nội dung đúng, nửa kia chọn sai
    players.forEach((p, i) => p.w.send(J({ type: "answer", pos: k, response: i % 2 === 0 ? correctIds(qs[i]) : [qs[i].options.find((o) => !isRightText(o.text) && !correctIds(qs[i]).includes(o.id)).id], clientMs: 500 })));
    await waitFor(host, (m) => m.type === "reveal" && m.pos === k);
    await sleep(300); // tin "result" của từng học sinh có thể đến sau tin "reveal" của giảng viên vài chục mili giây
    check(players.every((p, i) => last(p.w, "result")?.correct === (i % 2 === 0)), `câu ${k}: chấm đúng/sai sau khi đảo bị sai`);
    if (k < quiz.length - 1) host.send(J({ type: "next", pos: k })); else host.send(J({ type: "next", pos: k }));
  }
  await waitFor(host, (m) => m.type === "final");
  console.log(`  thứ tự câu: ${prompts.join(" > ")}`);
  check(prompts.join() !== quiz.map((q) => q.prompt).join(), "cả lớp: thứ tự câu không đổi");
  check(new Set(prompts).size === quiz.length, "cả lớp: có câu bị lặp / thiếu");
  check(optsByPlayer[2] > 3 || optsByPlayer.slice(0, 5).some((n) => n > 3), "cả lớp: đáp án không được đảo riêng từng học sinh: " + optsByPlayer);
  // nối lại giữa chừng trong phòng mới: cùng bố cục
}
{
  const { pin, host, players } = await room({ mode: "live", shuffleQuestions: false, shuffleOptions: true, trackAway: false });
  host.send(J({ type: "start" }));
  const p = players[3];
  const q0 = await waitFor(p.w, (m) => m.type === "question" && m.pos === 0);
  p.w.close(); await sleep(150); p.w = await open(pin); p.w.send(J({ type: "rejoin", token: p.token }));
  const rj = await waitFor(p.w, (m) => m.type === "rejoined");
  check(rj.question.options.map((o) => o.id).join() === q0.options.map((o) => o.id).join(), "cả lớp: nối lại đổi thứ tự đáp án");
  check(rj.question.prompt === "Câu số 1", "tắt đảo câu: câu đầu phải là câu 1");
  // away bị bỏ qua khi tắt theo dõi
  p.w.send(J({ type: "away", ms: 5000 })); await sleep(300);
  check(!(last(host, "roster")?.players ?? []).some((x) => x.away), "tắt theo dõi nhưng vẫn ghi rời màn hình");
}

// ======================= 4) TẮT HẾT: hành vi cũ =======================
{
  const { host, players } = await room({ mode: "live" });
  host.send(J({ type: "start" }));
  const qs = await Promise.all(players.map((p) => waitFor(p.w, (m) => m.type === "question")));
  check(qs.every((q) => q.prompt === "Câu số 1" && origOrder(q) === origOrder(quiz[0])), "tắt đảo: thứ tự phải giữ nguyên");
}

console.log(problems.length ? `\nVấn đề (${problems.length}):\n- ${problems.join("\n- ")}` : "\nTất cả kiểm tra đạt.");
process.exit(problems.length ? 1 : 0);

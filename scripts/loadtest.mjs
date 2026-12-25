// Thử tải: 70 học sinh + 1 host vào một phòng, chơi 3 câu.
// Dùng: npm run loadtest -- [http://localhost:8787] [soNguoi]
import WebSocket from "ws";
import { who } from "./ident.mjs";

const HTTP = process.argv[2] ?? "http://localhost:8787";
const WS = HTTP.replace(/^http/, "ws");
const N = Number(process.argv[3] ?? 70);
const SECRET = process.env.HOST_SECRET ?? "dev-secret";

const quiz = [
  { type: "single", prompt: "Thủ đô của Việt Nam?", options: [{ id: "a", text: "Hà Nội" }, { id: "b", text: "Huế" }, { id: "c", text: "Đà Nẵng" }, { id: "d", text: "Cần Thơ" }], correct: ["a"], timeLimitSec: 10 },
  { type: "single", prompt: "2 + 2 = 5 ?", options: [{ id: "a", text: "Đúng" }, { id: "b", text: "Sai" }], correct: ["b"], timeLimitSec: 10 },
  { type: "multi", prompt: "Số nguyên tố?", options: [{ id: "a", text: "2" }, { id: "b", text: "4" }, { id: "c", text: "7" }], correct: ["a", "c"], timeLimitSec: 10 },
];

const newToken = () => Buffer.from(Array.from({ length: 24 }, () => Math.floor(Math.random() * 256))).toString("base64url");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (arr, p) => [...arr].sort((a, b) => a - b)[Math.min(arr.length - 1, Math.floor((arr.length * p) / 100))];

let nConn = 0; // mỗi 100 kết nối đổi một địa chỉ giả: phòng không có danh sách lớp chỉ nhận 150 người từ một mạng
function open(pin) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS}/ws/${pin}`, { headers: { "cf-connecting-ip": `198.51.100.${Math.floor(nConn++ / 100)}` } });
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

const problems = [];
const check = (cond, msg) => { if (!cond) problems.push(msg); };

const res = await fetch(`${HTTP}/api/rooms`, {
  method: "POST",
  headers: { authorization: `Bearer ${SECRET}`, "content-type": "application/json" },
  body: JSON.stringify({ quiz, title: "Thử tải" }),
});
if (!res.ok) { console.error("Tạo phòng thất bại", res.status, await res.text()); process.exit(1); }
const { pin } = await res.json();
console.log(`Phòng PIN ${pin}, ${N} người chơi`);

// Host
const host = await open(pin);
const hostMsgs = [];
host.on("message", (d) => hostMsgs.push(JSON.parse(d.toString())));
host.send(JSON.stringify({ type: "hostAuth", key: SECRET }));
await sleep(300);
check(hostMsgs.some((m) => m.type === "hostReady"), "host không nhận hostReady");

// Học sinh vào phòng
const players = [];
const joinTimes = [];
const t0 = Date.now();
await Promise.all(
  Array.from({ length: N }, async (_, i) => {
    const ts = Date.now();
    const ws = await open(pin);
    const p = { ws, i, token: newToken(), msgs: [], questions: 0, acks: 0, results: 0, reveals: 0, finals: 0, leaked: false };
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString());
      p.msgs.push(m);
      if (m.type === "question") {
        if ("correct" in m) p.leaked = true;
        p.questions++;
        const q = quiz[m.pos];
        const answer = q.type === "multi" ? ["a", "c"] : [q.options[Math.floor(Math.random() * q.options.length)].id];
        setTimeout(() => ws.send(JSON.stringify({ type: "answer", pos: m.pos, response: answer })), 200 + Math.random() * 3000);
      }
      if (m.type === "ack") p.acks++;
      if (m.type === "result") p.results++;
      if (m.type === "reveal") p.reveals++;
      if (m.type === "final") p.finals++;
    });
    const joined = new Promise((resolve) => ws.on("message", (d) => { if (JSON.parse(d.toString()).type === "joined") resolve(); }));
    ws.send(JSON.stringify({ type: "join", ...who(`HS${String(i).padStart(2, "0")}`), token: p.token }));
    await joined;
    joinTimes.push(Date.now() - ts);
    players.push(p);
  }),
);
console.log(`Vào phòng xong sau ${Date.now() - t0} ms (p50 ${pct(joinTimes, 50)} ms, p95 ${pct(joinTimes, 95)} ms)`);

// Kiểm tra tên trùng
const dup = await open(pin);
const dupMsg = new Promise((r) => dup.once("message", (d) => r(JSON.parse(d.toString()))));
dup.send(JSON.stringify({ type: "join", ...who("hs00"), token: newToken() }));
check((await dupMsg).code === "nickname_taken", "tên trùng (không phân biệt hoa thường) không bị chặn");
dup.close();

// Mạng đứt giữa chừng: học sinh gửi lại "join" cùng token trên kết nối mới => vẫn là một người, không bị "tên trùng"
{
  const again = await open(pin);
  const r = new Promise((res) => again.on("message", (d) => { const m = JSON.parse(d.toString()); if (m.type === "rejoined" || m.type === "error" || m.type === "joined") res(m); }));
  again.send(JSON.stringify({ type: "join", ...who("HS05"), token: players.find((x) => x.i === 5).token }));
  const m = await r;
  check(m.type === "rejoined", `join lặp lại cùng token phải thành vào lại, nhận ${m.type}/${m.code}`);
  again.close();
  await sleep(300);
}

// Học sinh thử điều khiển phòng: phải bị bỏ qua
players[0].ws.send(JSON.stringify({ type: "start" }));
players[0].ws.send(JSON.stringify({ type: "kick", playerId: "x" }));
await sleep(500);
check(!players.some((p) => p.questions > 0), "học sinh tự bắt đầu được phòng");

// Chơi
host.send(JSON.stringify({ type: "start" }));
for (let q = 0; q < quiz.length; q++) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline && !hostMsgs.some((m) => m.type === "reveal" && m.pos === q)) await sleep(100);
  check(hostMsgs.some((m) => m.type === "reveal" && m.pos === q), `không có reveal cho câu ${q}`);
  await sleep(300);
  host.send(JSON.stringify({ type: "next", pos: q }));
  host.send(JSON.stringify({ type: "next", pos: q })); // gửi lặp (mạng chập chờn) không được nhảy cách câu
}
await sleep(1000);

const counted = players.filter((p) => p.i !== 5); // HS05 đã bị thay kết nối có chủ đích ở bài thử join lặp
const M = counted.length;
const sum = (k) => counted.reduce((a, p) => a + p[k], 0);
console.log(`Câu hỏi nhận: ${sum("questions")}/${M * 3}, ack: ${sum("acks")}/${M * 3}, kết quả riêng: ${sum("results")}/${M * 3}, reveal: ${sum("reveals")}/${M * 3}, final: ${sum("finals")}/${M}`);
check(sum("questions") === M * 3, "thiếu câu hỏi");
check(sum("acks") === M * 3, "thiếu ack");
check(sum("results") === M * 3, "thiếu kết quả riêng");
check(sum("finals") === M, "thiếu final");
check(!players.some((p) => p.leaked), "đáp án đúng bị lộ trong tin 'question'");

const top = hostMsgs.filter((m) => m.type === "final").at(-1);
console.log("Podium:", JSON.stringify(top?.podium));

// Vào lại bằng token
const p0 = players[1];
const token = p0.token;
const re = await open(pin);
const reMsg = new Promise((r) => re.on("message", (d) => { const m = JSON.parse(d.toString()); if (m.type === "rejoined" || m.type === "error") r(m); }));
re.send(JSON.stringify({ type: "rejoin", token }));
const reply = await reMsg;
check(reply.type === "rejoined" && reply.score > 0, "rejoin không giữ điểm");
console.log(`Rejoin: điểm giữ lại = ${reply.score}, hạng = ${reply.rank}`);

// Báo cáo đã được ghi vào D1 (nếu có cấu hình)
await sleep(1500);
const auth = { authorization: `Bearer ${SECRET}` };
const list = await (await fetch(`${HTTP}/api/sessions`, { headers: auth })).json();
const mine = list.sessions?.find((x) => x.pin === pin);
check(!!mine, "buổi chơi chưa được ghi vào D1");
if (mine) {
  const rep = await (await fetch(`${HTTP}/api/sessions/${mine.id}`, { headers: auth })).json();
  console.log(`Báo cáo: ${rep.session.playerCount} người, ${rep.session.playedCount} câu, tỉ lệ đúng từng câu: ${rep.questions.map((q) => q.pctCorrect + "%").join(", ")}`);
  check(rep.session.playerCount === N, `báo cáo thiếu người chơi (${rep.session.playerCount}/${N})`);
  check(rep.players[0].nickname === top?.podium?.[0]?.nick && rep.players[0].score === top?.podium?.[0]?.score, "hạng 1 trong báo cáo khác bục vinh danh");
  check(rep.players.every((p) => p.answers.length === 3), "thiếu đáp án trong báo cáo");
  check(rep.questions.every((q) => q.answered + q.unanswered === N), "thống kê câu hỏi không khớp số người");
  const sumScore = rep.players.reduce((a, p) => a + p.score, 0);
  check(rep.players.every((p) => p.answers.reduce((a, x) => a + (x?.p ?? 0), 0) === p.score), "tổng điểm từng câu không khớp tổng điểm");
}

players.forEach((p) => p.ws.close());
host.close(); re.close();

if (problems.length) { console.error("\nCÓ VẤN ĐỀ:\n- " + problems.join("\n- ")); process.exit(1); }
console.log("\nTất cả kiểm tra đạt.");
process.exit(0);

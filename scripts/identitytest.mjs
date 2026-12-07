// Thử họ tên thật + MSSV khi vào phòng. Dùng: node scripts/identitytest.mjs [http://localhost:8787] (cần `npm run dev`).
import WebSocket from "ws";
const HTTP = process.argv[2] ?? "http://localhost:8787";
const WS = HTTP.replace(/^http/, "ws");
const SECRET = process.env.HOST_SECRET ?? "dev-secret";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (o) => JSON.stringify(o);
const tok = () => Buffer.from(Array.from({ length: 24 }, () => Math.floor(Math.random() * 256))).toString("base64url");
const problems = []; const check = (c, m) => { if (!c) problems.push(m); };
const open = (pin) => new Promise((res) => { const w = new WebSocket(`${WS}/ws/${pin}`); w.msgs = []; w.on("message", (d) => { const s = String(d); if (s !== "pong") w.msgs.push(JSON.parse(s)); }); w.on("error", () => {}); w.on("open", () => res(w)); });
const waitFor = async (w, pred, ms = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const m = w.msgs.find(pred); if (m) return m; await sleep(25); } return null; };
const quiz = [
  { type: "single", prompt: "Câu 1", options: [{ id: "a", text: "Đúng" }, { id: "b", text: "Sai" }], correct: ["a"], timeLimitSec: null, points: 100 },
  { type: "single", prompt: "Câu 2", options: [{ id: "a", text: "X" }, { id: "b", text: "Y" }], correct: ["b"], timeLimitSec: null, points: 100 },
];
const newRoom = async (settings = { mode: "live" }) => {
  const r = await fetch(`${HTTP}/api/rooms`, { method: "POST", headers: { authorization: `Bearer ${SECRET}`, "content-type": "application/json" }, body: J({ quiz, title: "identity", settings }) });
  return (await r.json()).pin;
};
/** Gửi một yêu cầu vào phòng trên kết nối mới; trả về { w, msg } với msg là joined/rejoined/error đầu tiên. */
const tryJoin = async (pin, body, token = tok()) => {
  const w = await open(pin); w.send(J({ type: "join", token, ...body }));
  const msg = await waitFor(w, (m) => ["joined", "rejoined", "error"].includes(m.type));
  return { w, msg, token };
};
const errCode = (r) => (r.msg?.type === "error" ? r.msg.code : r.msg?.type ?? "(không trả lời)");

const pin = await newRoom();
const host = await open(pin); host.send(J({ type: "hostAuth", key: SECRET })); await waitFor(host, (m) => m.type === "hostReady");

// ---- Kiểm tra dữ liệu ----
check(errCode(await tryJoin(pin, { nickname: "Chỉ biệt danh" })) === "bad_name", "thiếu họ tên và MSSV mà vẫn vào được (kiểu cũ chỉ có biệt danh)");
check(errCode(await tryJoin(pin, { name: "Lê Văn An" })) === "bad_sid", "thiếu MSSV phải bị từ chối");
check(errCode(await tryJoin(pin, { sid: "2021601234" })) === "bad_name", "thiếu họ tên phải bị từ chối");
check(errCode(await tryJoin(pin, { name: "A", sid: "2021601234" })) === "bad_name", "họ tên 1 ký tự phải bị từ chối");
check(errCode(await tryJoin(pin, { name: "An 123", sid: "2021601234" })) === "bad_name", "họ tên có số phải bị từ chối");
check(errCode(await tryJoin(pin, { name: "Lê Văn An", sid: "12" })) === "bad_sid", "MSSV quá ngắn phải bị từ chối");
check(errCode(await tryJoin(pin, { name: "Lê Văn An", sid: "20-21" })) === "bad_sid", "MSSV có ký tự đặc biệt phải bị từ chối");
check(errCode(await tryJoin(pin, { name: "Lê Văn An", sid: "2021601234", nickname: "x".repeat(21) })) === "bad_nickname", "biệt danh quá dài phải bị từ chối");

// ---- Vào được: biệt danh không bắt buộc ----
const an = await tryJoin(pin, { name: "  Lê   Văn An ", sid: " 2021 601234 " });
check(an.msg?.type === "joined", "họ tên + MSSV hợp lệ, không biệt danh, phải vào được: " + errCode(an));
check(an.msg?.nickname === "Lê Văn An", "tên hiển thị (không biệt danh) phải là họ tên đã chuẩn hóa: " + an.msg?.nickname);
check(an.msg?.sid === "2021601234", "MSSV phải được chuẩn hóa: " + an.msg?.sid);
const binh = await tryJoin(pin, { name: "Trần Thị Bình", sid: "dh2021b02", nickname: "Bống" });
check(binh.msg?.type === "joined" && binh.msg.nickname === "Bống" && binh.msg.sid === "DH2021B02", "có biệt danh thì hiển thị biệt danh, MSSV viết hoa: " + J(binh.msg));

// ---- Trùng ----
check(errCode(await tryJoin(pin, { name: "Lê Văn An", sid: "2021601234" })) === "sid_taken", "cùng MSSV đang online phải bị từ chối (sid_taken)");
check(errCode(await tryJoin(pin, { name: "Lê Văn An", sid: "2021601999" })) === "name_taken", "trùng họ tên (không biệt danh) phải nhắc điền biệt danh");
const dupAlias = await tryJoin(pin, { name: "Phạm Văn Cường", sid: "2021601777", nickname: "bống" });
check(errCode(dupAlias) === "nickname_taken", "trùng biệt danh (không phân biệt hoa thường) phải bị từ chối: " + errCode(dupAlias));
const sameNameAlias = await tryJoin(pin, { name: "Lê Văn An", sid: "2021601888", nickname: "An Hai" });
check(sameNameAlias.msg?.type === "joined", "trùng họ tên nhưng có biệt danh khác thì được vào: " + errCode(sameNameAlias));

// ---- Một "join" lặp lại cùng token vẫn là một người ----
{ const again = await tryJoin(pin, { name: "Lê Văn An", sid: "2021601234" }, an.token); check(again.msg?.type === "rejoined", "gửi lại join cùng token phải là rejoined: " + errCode(again)); an.w = again.w; } // kết nối cũ bị thay thế bằng kết nối mới

// ---- Giảng viên thấy họ tên, MSSV, biệt danh; học sinh khác không thấy MSSV ----
await sleep(1300);
const roster = [...host.msgs].reverse().find((m) => m.type === "roster");
const rb = roster?.players.find((p) => p.sid === "DH2021B02");
check(!!rb && rb.name === "Trần Thị Bình" && rb.alias === "Bống" && rb.nick === "Bống", "roster của giảng viên thiếu họ tên/MSSV/biệt danh: " + J(rb));
const ra = roster?.players.find((p) => p.sid === "2021601234");
check(!!ra && ra.alias === "" && ra.nick === "Lê Văn An", "roster: người không biệt danh sai: " + J(ra));
const names = [...an.w.msgs].reverse().find((m) => Array.isArray(m.names));
const leak = an.w.msgs.find((m) => J(m).includes("DH2021B02"));
check(names && names.names.includes("Bống") && !leak, "học sinh khác không được thấy MSSV của bạn: " + J(leak));
check(!J(an.w.msgs).includes('"name":"Trần'), "học sinh khác không được thấy họ tên thật của người dùng biệt danh");

// ---- Mất kết nối rồi vào lại bằng thiết bị khác (MSSV + đúng họ tên) ----
binh.w.close(); await sleep(400);
const wrong = await tryJoin(pin, { name: "Người Khác", sid: "DH2021B02" });
check(errCode(wrong) === "sid_mismatch", "MSSV đúng nhưng họ tên sai không được chiếm chỗ: " + errCode(wrong));
const takeover = await tryJoin(pin, { name: "tran thi binh", sid: "dh2021b02" }); // không phân biệt hoa thường và dấu khi đối chiếu họ tên
check(takeover.msg?.type === "rejoined" && takeover.msg.nickname === "Bống", "thiết bị mới nhận lại người cũ: " + J(takeover.msg));
const oldTok = await open(pin); oldTok.send(J({ type: "rejoin", token: binh.token }));
check((await waitFor(oldTok, (m) => ["rejoined", "error"].includes(m.type)))?.type === "error", "mã cũ phải mất hiệu lực sau khi thiết bị mới nhận lại");

// ---- Đang chơi: người rớt mạng vẫn vào lại được bằng MSSV, người mới thì không ----
host.send(J({ type: "start" })); await waitFor(an.w, (m) => m.type === "question");
an.w.close(); await sleep(400);
const mid = await tryJoin(pin, { name: "Lê Văn An", sid: "2021601234" });
check(mid.msg?.type === "rejoined", "đang chơi, đổi máy bằng MSSV phải vào lại được: " + errCode(mid));
check(errCode(await tryJoin(pin, { name: "Người Mới", sid: "2021609999" })) === "closed", "người mới vào khi đã bắt đầu phải bị từ chối");
mid.w.send(J({ type: "answer", pos: 0, response: ["a"], clientMs: 1500 })); await sleep(300);
host.send(J({ type: "end" })); await sleep(2500);

// ---- Báo cáo lưu họ tên, MSSV, biệt danh ----
const auth = { authorization: `Bearer ${SECRET}` };
const list = await (await fetch(`${HTTP}/api/sessions`, { headers: auth })).json();
const ses = list.sessions.find((x) => x.pin === pin);
check(!!ses, "không có báo cáo");
if (ses) {
  const rep = await (await fetch(`${HTTP}/api/sessions/${ses.id}`, { headers: auth })).json();
  const by = (sid) => rep.players.find((p) => p.studentId === sid);
  check(by("2021601234")?.name === "Lê Văn An" && by("2021601234")?.nickname === "", "báo cáo: người không biệt danh sai: " + J(by("2021601234")));
  check(by("DH2021B02")?.name === "Trần Thị Bình" && by("DH2021B02")?.nickname === "Bống", "báo cáo: người có biệt danh sai: " + J(by("DH2021B02")));
  check(rep.players.length === 3, "báo cáo phải có 3 người, nhận " + rep.players.length);
  console.log("báo cáo:", rep.players.map((p) => `${p.rank}. ${p.name} [${p.studentId}] "${p.nickname}" ${p.score}đ`).join(" | "));
}
console.log(problems.length ? "\nVấn đề:\n- " + problems.join("\n- ") : "\nTất cả kiểm tra đạt.");
process.exit(problems.length ? 1 : 0);

// Danh sách lớp: API (tạo/sửa/xóa/đọc, tách theo giảng viên, kiểm tra dữ liệu), chỉ sinh viên trong danh sách mới vào được phòng, báo cáo liệt kê người vắng.
import WebSocket from "ws";
const HTTP = process.argv[2] ?? process.env.BASE ?? "http://localhost:8787";
const WS = HTTP.replace(/^http/, "ws");
const K1 = process.env.HOST_SECRET ?? "dev-secret", K2 = process.env.HOST_SECRET_2 ?? "dev-secret-2";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (o) => JSON.stringify(o);
const tok = () => Buffer.from(Array.from({ length: 24 }, () => Math.floor(Math.random() * 256))).toString("base64url");
const problems = []; const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const open = (pin) => new Promise((res) => { const w = new WebSocket(`${WS}/ws/${pin}`); w.msgs = []; w.on("message", (d) => { const s = String(d); if (s !== "pong") w.msgs.push(JSON.parse(s)); }); w.on("error", () => {}); w.on("open", () => res(w)); });
const waitFor = async (w, pred, ms = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const m = w.msgs.find(pred); if (m) return m; await sleep(25); } return null; };
const call = (key, path, method = "GET", body) => fetch(HTTP + path, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? J(body) : undefined });
const tryJoin = async (pin, body) => { const w = await open(pin); w.send(J({ type: "join", token: tok(), ...body })); const msg = await waitFor(w, (m) => ["joined", "rejoined", "error"].includes(m.type)); return { w, msg }; };
const code = (r) => (r.msg?.type === "error" ? r.msg.code : r.msg?.type ?? "(không trả lời)");

// ---- API ----
check((await fetch(HTTP + "/api/rosters")).status === 401, "không có mã thì phải 401");
const STUDENTS = [{ sid: "21001234", name: "Nguyễn Văn An" }, { sid: "21001235", name: "Trần Thị Bình" }, { sid: "dh21c03", name: "Lê Văn Cường" }, { sid: "21001237", name: "Phạm Thị Dung" }];
check((await call(K1, "/api/rosters", "POST", { name: "", students: STUDENTS })).status === 400, "tên rỗng phải bị từ chối");
check((await call(K1, "/api/rosters", "POST", { name: "X", students: [] })).status === 400, "danh sách rỗng phải bị từ chối");
check((await call(K1, "/api/rosters", "POST", { name: "X", students: [{ sid: "21001234", name: "An Một" }, { sid: "21001234", name: "An Hai" }] })).status === 400, "MSSV trùng phải bị từ chối");
check((await call(K1, "/api/rosters", "POST", { name: "X", students: [{ sid: "12", name: "An Một" }] })).status === 400, "MSSV sai phải bị từ chối");
check((await call(K1, "/api/rosters", "POST", { name: "X", students: Array.from({ length: 501 }, (_, i) => ({ sid: String(10000 + i), name: "Sinh Vien" })) })).status === 400, "quá 500 sinh viên phải bị từ chối");
const created = await (await call(K1, "/api/rosters", "POST", { name: "Lớp thử A", students: STUDENTS })).json();
check(!!created.id && created.count === 4, "tạo danh sách thất bại: " + J(created));
const list = await (await call(K1, "/api/rosters")).json();
check(list.rosters.some((r) => r.id === created.id && r.name === "Lớp thử A" && r.count === 4), "danh sách không có mục vừa tạo: " + J(list));
const detail = await (await call(K1, `/api/rosters/${created.id}`)).json();
check(detail.students.length === 4 && detail.students.some((s) => s.sid === "DH21C03"), "MSSV phải được viết hoa khi lưu: " + J(detail.students));
// giảng viên 2 không thấy, không sửa, không xóa, không dùng được để tạo phòng
check(!(await (await call(K2, "/api/rosters")).json()).rosters.some((r) => r.id === created.id), "giảng viên khác không được thấy danh sách");
check((await call(K2, `/api/rosters/${created.id}`)).status === 404, "giảng viên khác đọc phải 404");
check((await call(K2, `/api/rosters/${created.id}`, "PUT", { name: "Hack", students: STUDENTS })).status === 404, "giảng viên khác sửa phải 404");
await call(K2, `/api/rosters/${created.id}`, "DELETE");
check((await call(K1, `/api/rosters/${created.id}`)).status === 200, "giảng viên khác xóa không được làm mất danh sách");
const quiz = [{ type: "single", prompt: "Câu 1", options: [{ id: "a", text: "Đúng" }, { id: "b", text: "Sai" }], correct: ["a"], timeLimitSec: null, points: 100 }];
const mk = (key, rosterId) => call(key, "/api/rooms", "POST", { quiz, title: "roster", rosterId, settings: { mode: "live" } });
check((await mk(K2, created.id)).status === 404, "giảng viên khác không được dùng danh sách để tạo phòng");
check((await mk(K1, "khong-co")).status === 404, "danh sách không tồn tại phải 404");

// ---- Vào phòng ----
const pin = (await (await mk(K1, created.id)).json()).pin;
const host = await open(pin); host.send(J({ type: "hostAuth", key: K1 }));
const ready = await waitFor(host, (m) => m.type === "hostReady");
check(ready?.roster?.name === "Lớp thử A" && ready.roster.total === 4, "hostReady phải có thông tin danh sách lớp: " + J(ready?.roster));
check(code(await tryJoin(pin, { name: "Nguyễn Văn An", sid: "21009999" })) === "roster_mismatch", "MSSV không có trong danh sách phải bị từ chối");
check(code(await tryJoin(pin, { name: "Nguyễn Văn Bảo", sid: "21001234" })) === "roster_mismatch", "đúng MSSV nhưng sai họ tên phải bị từ chối");
check(code(await tryJoin(pin, { name: "Ai Đó", sid: "21001234", nickname: "Biệt" })) === "roster_mismatch", "biệt danh không giúp qua được kiểm tra danh sách");
const an = await tryJoin(pin, { name: "nguyen van an", sid: "21001234" });
check(an.msg?.type === "joined" && an.msg.name === "Nguyễn Văn An", "họ tên gõ không dấu/chữ thường phải vào được và ghi tên chuẩn: " + J(an.msg));
const cuong = await tryJoin(pin, { name: "Cường Lê Văn", sid: "DH21c03" });
check(cuong.msg?.type === "joined" && cuong.msg.name === "Lê Văn Cường" && cuong.msg.sid === "DH21C03", "đảo thứ tự từ + MSSV chữ thường phải vào được: " + J(cuong.msg));
check(code(await tryJoin(pin, { name: "Nguyễn Văn An", sid: "21001234" })) === "sid_taken", "cùng MSSV đang online vẫn phải bị từ chối");
await sleep(1300);
const rost = [...host.msgs].reverse().find((m) => m.type === "roster");
check(rost?.players.length === 2, "giảng viên phải thấy 2 người: " + rost?.players.length);

// Sửa danh sách sau khi phòng đã tạo không ảnh hưởng phòng đang chạy (bản chụp)
check((await call(K1, `/api/rosters/${created.id}`, "PUT", { name: "Lớp thử A (sửa)", students: STUDENTS.slice(0, 2) })).status === 200, "sửa danh sách thất bại");
host.send(J({ type: "start" })); await waitFor(an.w, (m) => m.type === "question");
an.w.send(J({ type: "answer", pos: 0, response: ["a"], clientMs: 1500 })); await sleep(400);
host.send(J({ type: "end" })); await sleep(2500);

// ---- Báo cáo: người vắng theo bản chụp lúc chơi ----
const sessions = (await (await call(K1, "/api/sessions")).json()).sessions;
const ses = sessions.find((s) => s.pin === pin);
check(!!ses, "không có báo cáo");
if (ses) {
  const rep = await (await call(K1, `/api/sessions/${ses.id}`)).json();
  check(rep.roster?.name === "Lớp thử A" && rep.roster.total === 4, "báo cáo phải ghi danh sách lớp lúc chơi (bản chụp, không phải bản đã sửa): " + J(rep.roster));
  const absent = (rep.roster?.absent ?? []).map((a) => a.sid).sort();
  check(J(absent) === J(["21001235", "21001237"]), "người vắng phải là Bình và Dung: " + J(absent));
  check(rep.players.length === 2 && rep.players.find((p) => p.studentId === "DH21C03")?.name === "Lê Văn Cường", "báo cáo người chơi sai: " + J(rep.players.map((p) => [p.name, p.studentId])));
}
// buổi không dùng danh sách: không có mục roster
const plain = (await (await call(K1, "/api/rooms", "POST", { quiz, title: "plain", settings: { mode: "live" } })).json()).pin;
const w2 = await open(plain); w2.send(J({ type: "hostAuth", key: K1 }));
check((await waitFor(w2, (m) => m.type === "hostReady"))?.roster === null, "phòng không dùng danh sách: roster phải là null");
check(code(await tryJoin(plain, { name: "Người Lạ", sid: "99990001" })) === "joined", "phòng không dùng danh sách: ai cũng vào được");

await call(K1, `/api/rosters/${created.id}`, "DELETE");
check((await call(K1, `/api/rosters/${created.id}`)).status === 404, "xóa danh sách thất bại");
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Tất cả kiểm tra đạt");
process.exit(problems.length ? 1 : 0);

// Lưu trữ dữ liệu cá nhân: thông tin công khai về thời hạn lưu, tự xóa báo cáo và danh sách lớp quá hạn, ẩn danh một buổi chơi (chỉ chủ sở hữu, không hoàn lại).
// Cần máy chủ thử có PURGE_INTERVAL_MIN=0 (tests/e2e/run.mjs đã đặt). Khi chạy qua `npm run e2e`, dữ liệu nằm ở E2E_STATE.
import { execSync } from "node:child_process";
import { writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const PERSIST = process.env.E2E_STATE ? ` --persist-to "${process.env.E2E_STATE}"` : "";
const HTTP = process.argv[2] ?? process.env.BASE ?? "http://localhost:8787";
const K1 = process.env.HOST_SECRET ?? "dev-secret", K2 = process.env.HOST_SECRET_2 ?? "dev-secret-2";
const problems = []; const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const call = (key, path, method = "GET", body) => fetch(HTTP + path, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
const runSql = (text) => { const f = join(tmpdir(), `retention-${process.pid}.sql`); writeFileSync(f, text); try { execSync(`npx wrangler d1 execute quiz-db --local${PERSIST} --file "${f}"`, { stdio: "pipe" }); } finally { rmSync(f, { force: true }); } };
const DAY = 86400000, now = Date.now();

// thông tin công khai (không cần mã), cho màn hình vào phòng của sinh viên
const cfg = await fetch(HTTP + "/api/public-config");
check(cfg.status === 200, "public-config phải mở công khai: " + cfg.status);
const cj = await cfg.json();
check(Number.isInteger(cj.retentionDays) && cj.retentionDays >= 0, "retentionDays không hợp lệ: " + JSON.stringify(cj));
check(cj.retentionDays === 365, "mặc định phải là 365 ngày: " + cj.retentionDays);

const snap = JSON.stringify([{ type: "single", prompt: "Q", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], correct: ["a"], timeLimitSec: 20, points: 100 }]).replace(/'/g, "''");
const sess = (id, owner, finished, extra = "") => `INSERT INTO sessions (id, owner_id, title, pin, settings, quiz_snapshot, question_count, played_count, player_count, created_at, finished_at${extra ? ", roster_name, roster_snapshot" : ""}) VALUES ('${id}','${owner}','Buổi ${id}','111111','{}','${snap}',1,1,2,${finished - 1000},${finished}${extra ? `,'Lớp X','${extra}'` : ""});`;
const pl = (id, sid, rank, name, mssv, nick) => `INSERT INTO players (id, session_id, nickname, student_name, student_id, score, rank, correct_count, answers) VALUES ('${id}','${sid}','${nick}','${name}','${mssv}',${100 * (3 - rank)},${rank},1,'[{"r":["a"],"c":1,"ms":2000,"p":100}]');`;
const roster = JSON.stringify([{ sid: "21001234", name: "Nguyễn Văn An" }, { sid: "21001235", name: "Trần Thị Bình" }]);
// owner của giảng viên 1: lấy bằng cách tạo một buổi qua API rồi đọc lại danh sách? Đơn giản hơn: dùng cùng owner với danh sách API.
const cr = await (await call(K1, "/api/rosters", "POST", { name: "Lớp hết hạn", students: [{ sid: "21001234", name: "Nguyễn Văn An" }] })).json();
const cr2 = await (await call(K1, "/api/rosters", "POST", { name: "Lớp còn hạn", students: [{ sid: "21001234", name: "Nguyễn Văn An" }] })).json();
const owner = execSync(`npx wrangler d1 execute quiz-db --local${PERSIST} --json --command "SELECT owner_id FROM rosters WHERE id='${cr.id}'"`, { encoding: "utf8" });
const OWNER = JSON.parse(owner)[0].results[0].owner_id;
runSql([
  "DELETE FROM sessions WHERE id LIKE 'ret-%';",
  sess("ret-old", OWNER, now - 400 * DAY),
  pl("ret-old-1", "ret-old", 1, "Nguyễn Văn An", "21001234", ""),
  sess("ret-new", OWNER, now - 10 * DAY, roster),
  pl("ret-new-1", "ret-new", 1, "Nguyễn Văn An", "21001234", "Cá Heo"),
  pl("ret-new-2", "ret-new", 2, "Trần Thị Bình", "21001235", ""),
  `UPDATE rosters SET updated_at = ${now - 400 * DAY} WHERE id = '${cr.id}';`,
].join("\n"));

// mọi yêu cầu của giảng viên đều dọn dữ liệu quá hạn
let list = (await (await call(K1, "/api/sessions")).json()).sessions;
check(!list.some((s) => s.id === "ret-old"), "buổi quá 365 ngày phải bị xóa");
check(list.some((s) => s.id === "ret-new"), "buổi còn hạn phải còn");
const left = execSync(`npx wrangler d1 execute quiz-db --local${PERSIST} --json --command "SELECT COUNT(*) AS n FROM players WHERE id LIKE 'ret-old-%'"`, { encoding: "utf8" });
check(JSON.parse(left)[0].results[0].n === 0, "người chơi của buổi quá hạn phải bị xóa theo");
const rl = (await (await call(K1, "/api/rosters")).json()).rosters;
check(!rl.some((r) => r.id === cr.id), "danh sách lớp quá hạn phải bị xóa");
check(rl.some((r) => r.id === cr2.id), "danh sách lớp còn hạn phải còn");

// ẩn danh
check((await fetch(HTTP + "/api/sessions/ret-new", { method: "PATCH", body: "{}" })).status === 401, "không có mã thì PATCH phải 401");
check((await call(K1, "/api/sessions/ret-new", "PATCH", { anonymize: false })).status === 400, "thiếu anonymize:true phải 400");
check((await call(K1, "/api/sessions/khong-co", "PATCH", { anonymize: true })).status === 404, "buổi không tồn tại phải 404");
let rep = await (await call(K1, "/api/sessions/ret-new")).json();
check(!rep.anonymized && rep.players[0].name === "Nguyễn Văn An" && rep.players[0].studentId === "21001234", "trước khi ẩn danh phải thấy họ tên + MSSV: " + JSON.stringify(rep.players[0]));
check(rep.roster && rep.roster.absent.length === 0, "trước khi ẩn danh báo cáo có danh sách lớp");
const other = await call(K2, "/api/sessions/ret-new", "PATCH", { anonymize: true });
check(other.status === 404, "giảng viên khác ẩn danh phải 404, nhận " + other.status);
rep = await (await call(K1, "/api/sessions/ret-new")).json();
check(rep.players[0].name === "Nguyễn Văn An", "giảng viên khác không được làm mất tên");
const ok = await call(K1, "/api/sessions/ret-new", "PATCH", { anonymize: true });
check(ok.status === 200, "ẩn danh phải 200, nhận " + ok.status);
rep = await (await call(K1, "/api/sessions/ret-new")).json();
check(rep.anonymized === true, "báo cáo phải đánh dấu đã ẩn danh");
check(rep.players.every((p) => p.studentId === "" && /^Ẩn danh \d+$/.test(p.name)), "tên/MSSV phải bị xóa: " + JSON.stringify(rep.players.map((p) => [p.name, p.studentId, p.nickname])));
check(rep.players.every((p) => !p.nickname || /^Ẩn danh \d+$/.test(p.nickname)), "biệt danh phải bị xóa");
check(rep.players[0].score === 200 && rep.players[1].score === 100, "điểm phải được giữ: " + JSON.stringify(rep.players.map((p) => p.score)));
check(!rep.roster, "danh sách lớp lưu kèm phải bị xóa (không lộ người vắng)");
check(!JSON.stringify(rep).includes("21001234") && !JSON.stringify(rep).includes("Nguyễn Văn An"), "báo cáo không được còn họ tên/MSSV");

// phòng chơi cũng giữ họ tên + MSSV: ẩn danh hoặc xóa báo cáo phải xóa luôn ở đó
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (pin) => new Promise((res) => { const w = new WebSocket(`${HTTP.replace(/^http/, "ws")}/ws/${pin}`); w.m = []; w.onmessage = (e) => w.m.push(JSON.parse(e.data)); w.onopen = () => res(w); w.onerror = () => res(null); });
const token = "r".repeat(40);
for (const [how, method, body] of [["ẩn danh", "PATCH", { anonymize: true }], ["xóa", "DELETE"]]) {
  const title = `ret-phòng-${how}`;
  const { pin } = await (await call(K1, "/api/rooms", "POST", { quiz: JSON.parse(snap), title })).json();
  const host = await open(pin), stu = await open(pin);
  host.send(JSON.stringify({ type: "hostAuth", key: K1 })); stu.send(JSON.stringify({ type: "join", name: "Trần Thị Bình", sid: "21001235", token })); await sleep(800);
  host.send(JSON.stringify({ type: "start" })); await sleep(300);
  stu.send(JSON.stringify({ type: "answer", pos: 0, response: ["a"] })); await sleep(500);
  host.send(JSON.stringify({ type: "next", pos: 0 })); await sleep(1200);
  const s = (await (await call(K1, "/api/sessions")).json()).sessions.find((x) => x.title === title);
  check(s && s.avg_score > 0 && s.avg_time_ms > 0, "danh sách báo cáo phải có điểm và thời gian trung bình: " + JSON.stringify(s));
  const back = await open(pin); back?.send(JSON.stringify({ type: "rejoin", token })); await sleep(300);
  check(back?.m[0]?.sid === "21001235", `trước khi ${how}, học sinh phải vào lại xem được kết quả`);
  check((await call(K2, `/api/sessions/${s.id}`, method, body)).status !== 500 && (await fetch(`${HTTP}/api/rooms/${pin}/status`)).status === 200, "giảng viên khác không xóa được phòng");
  check((await call(K1, `/api/sessions/${s.id}`, method, body)).status === 200, `${how} phải 200`);
  check((await fetch(`${HTTP}/api/rooms/${pin}/status`)).status === 404 && (await open(pin)) === null, `sau khi ${how}, phòng phải biến mất cùng họ tên, MSSV`);
  await call(K1, `/api/sessions/${s.id}`, "DELETE");
}

runSql("DELETE FROM sessions WHERE id LIKE 'ret-%';");
await call(K1, `/api/rosters/${cr2.id}`, "DELETE");
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Tất cả kiểm tra đạt");
process.exit(problems.length ? 1 : 0);

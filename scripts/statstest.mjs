// Kiểm tra thống kê theo đề: /api/quizzes/:id/stats và số lần chơi trong danh sách (cần npm run dev đang chạy, đã áp migration 0006).
import { execSync } from "node:child_process";
import { writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// Khi chạy qua `npm run e2e`, dữ liệu thử nằm ở thư mục riêng (E2E_STATE); chạy tay với `npm run dev` thì dùng dữ liệu mặc định.
const PERSIST = process.env.E2E_STATE ? ` --persist-to "${process.env.E2E_STATE}"` : "";
const HTTP = process.env.BASE ?? "http://localhost:8787";
const K = process.env.HOST_SECRET ?? "dev-secret";
const H = { authorization: `Bearer ${K}`, "content-type": "application/json" };
const problems = [];
const check = (c, m) => { if (!c) problems.push(m); };
const runSql = (text) => { const f = join(tmpdir(), `statstest-${process.pid}.sql`); writeFileSync(f, text); try { execSync(`npx wrangler d1 execute quiz-db --local${PERSIST} --file "${f}"`, { stdio: "pipe" }); } finally { rmSync(f, { force: true }); } };
const get = (p) => fetch(HTTP + p, { headers: H });

const q = (prompt, correct = "a") => ({ type: "single", prompt, options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], correct: [correct], timeLimitSec: 20, points: 100 });
const created = await (await fetch(HTTP + "/api/quizzes", { method: "POST", headers: H, body: JSON.stringify({ title: "Đề thống kê thử", questions: [q("Hà Nội là thủ đô?"), q("2 + 2 = 4?")] }) })).json();
const id = created.id;
check(typeof id === "string", "không tạo được đề: " + JSON.stringify(created));
runSql("DELETE FROM sessions WHERE id LIKE 'statstest-%';");

check((await fetch(HTTP + `/api/quizzes/${id}/stats`)).status === 401, "không có mã giảng viên phải bị từ chối");
check((await get(`/api/quizzes/khong-ton-tai/stats`)).status === 404, "đề không tồn tại phải 404");

// chưa có buổi nào
let s = await (await get(`/api/quizzes/${id}/stats`)).json();
check(s.sessions === 0 && s.avgPct === null && s.questions.length === 0, "đề chưa chơi phải trống: " + JSON.stringify(s));
let list = (await (await get("/api/quizzes")).json()).quizzes.find((x) => x.id === id);
check(list && list.plays === 0 && list.last_played === null, "danh sách phải có plays=0: " + JSON.stringify(list));

// hai buổi: buổi 1 có 2 người chơi (câu 1 đúng 1/2, câu 2 đúng 0/2); buổi 2 có 1 người (đúng cả hai)
const snap = JSON.stringify([q("Hà Nội là thủ đô?"), q("2 + 2 = 4?")]).replace(/'/g, "''");
const A = (c, ms) => ({ r: ["a"], c, ms, p: c ? 100 : 0 });
const now = Date.now();
const sess = (sid, at, players) => `INSERT INTO sessions (id, owner_id, quiz_id, title, pin, settings, quiz_snapshot, question_count, played_count, player_count, created_at, finished_at) VALUES ('${sid}','teacher','${id}','t','000000','{}','${snap}',2,2,${players},${at},${at});`;
const pl = (pid, sid, score, answers) => `INSERT INTO players (id, session_id, nickname, score, rank, correct_count, answers) VALUES ('${pid}','${sid}','n${pid}',${score},1,0,'${JSON.stringify(answers)}');`;
runSql([
  sess("statstest-1", now - 5000, 2),
  pl("statstest-p1", "statstest-1", 100, [A(1, 2000), A(0, 4000)]),
  pl("statstest-p2", "statstest-1", 0, [A(0, 3000), null]),
  sess("statstest-2", now - 1000, 1),
  pl("statstest-p3", "statstest-2", 300, [A(1, 1000), A(1, 1000)]),
].join("\n"));

s = await (await get(`/api/quizzes/${id}/stats`)).json();
check(s.sessions === 2 && s.players === 3, "đếm buổi/người sai: " + JSON.stringify(s));
check(s.avgPct === 50, `tỉ lệ đúng chung phải 50% (3/6), nhận ${s.avgPct}`);
check(s.avgScore === Math.round((100 + 0 + 300) / 3), "điểm TB sai: " + s.avgScore);
check(s.lastAt === now - 1000, "lastAt sai");
check(s.trend.length === 2 && s.trend[0].pct === 25 && s.trend[1].pct === 100, "xu hướng sai: " + JSON.stringify(s.trend));
check(s.questions[0].prompt === "2 + 2 = 4?" && s.questions[0].pct === 33.3, "câu khó nhất phải là câu 2 (1/3): " + JSON.stringify(s.questions[0]));
check(s.questions[1].pct === 66.7, "câu 1 phải 2/3: " + JSON.stringify(s.questions[1]));
check(s.questions[1].sessions === 2, "câu 1 phải xuất hiện ở 2 buổi");
check(s.title === "Đề thống kê thử", "thiếu title");

list = (await (await get("/api/quizzes")).json()).quizzes.find((x) => x.id === id);
check(list.plays === 2 && list.last_played === now - 1000, "danh sách phải có plays=2 và lần gần nhất: " + JSON.stringify(list));

// buổi của đề khác không lẫn vào; dữ liệu người chơi hỏng không làm sập
runSql([
  `INSERT INTO sessions (id, owner_id, quiz_id, title, pin, settings, quiz_snapshot, question_count, played_count, player_count, created_at, finished_at) VALUES ('statstest-other','teacher','khac','t','000000','{}','[]',0,0,0,${now},${now});`,
  `INSERT INTO players (id, session_id, nickname, score, rank, correct_count, answers) VALUES ('statstest-bad','statstest-2','x',0,2,0,'khong phai json');`,
].join("\n"));
s = await (await get(`/api/quizzes/${id}/stats`)).json();
check(s.sessions === 2, "buổi của đề khác không được lẫn vào: " + s.sessions);
check(s.players === 4, "dòng hỏng vẫn tính là một người chơi (chưa trả lời): " + s.players);

runSql("DELETE FROM sessions WHERE id LIKE 'statstest-%';");
await fetch(HTTP + `/api/quizzes/${id}`, { method: "DELETE", headers: H }); // chuyển vào thùng rác
await fetch(HTTP + `/api/quizzes/${id}?purge=1`, { method: "DELETE", headers: H }); // xóa vĩnh viễn
if (problems.length) { console.log("LỖI:\n- " + problems.join("\n- ")); process.exit(1); }
console.log("OK: thống kê theo đề đạt");

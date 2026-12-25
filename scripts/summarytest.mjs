// Tổng hợp điểm theo MSSV: gộp nhiều buổi, lọc theo đề, tách theo giảng viên, bỏ buổi đã ẩn danh.
import { execSync } from "node:child_process";
import { writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const PERSIST = process.env.E2E_STATE ? ` --persist-to "${process.env.E2E_STATE}"` : "";
const HTTP = process.argv[2] ?? process.env.BASE ?? "http://localhost:8787";
const K1 = process.env.HOST_SECRET ?? "dev-secret", K2 = process.env.HOST_SECRET_2 ?? "dev-secret-2";
const problems = []; const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const call = (key, path, method = "GET", body) => fetch(HTTP + path, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
const runSql = (text) => { const f = join(tmpdir(), `summary-${process.pid}.sql`); writeFileSync(f, text); try { execSync(`npx wrangler d1 execute quiz-db --local${PERSIST} --file "${f}"`, { stdio: "pipe" }); } finally { rmSync(f, { force: true }); } };
const sqlJson = (q) => JSON.parse(execSync(`npx wrangler d1 execute quiz-db --local${PERSIST} --json --command "${q}"`, { encoding: "utf8" }))[0].results;
const DAY = 86400000, now = Date.now();

check((await fetch(HTTP + "/api/students/summary")).status === 401, "không có mã thì phải 401");
// lấy owner_id của giảng viên 1 và 2 qua danh sách lớp
const r1 = await (await call(K1, "/api/rosters", "POST", { name: "tmp-sum", students: [{ sid: "21001234", name: "An Một" }] })).json();
const r2 = await (await call(K2, "/api/rosters", "POST", { name: "tmp-sum", students: [{ sid: "21001234", name: "An Một" }] })).json();
const O1 = sqlJson(`SELECT owner_id FROM rosters WHERE id='${r1.id}'`)[0].owner_id, O2 = sqlJson(`SELECT owner_id FROM rosters WHERE id='${r2.id}'`)[0].owner_id;
await call(K1, `/api/rosters/${r1.id}`, "DELETE"); await call(K2, `/api/rosters/${r2.id}`, "DELETE");

const snap = JSON.stringify([{ type: "single", prompt: "Q", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], correct: ["a"], timeLimitSec: 20, points: 100 }]).replace(/'/g, "''");
const sess = (id, owner, quiz, daysAgo, played) => `INSERT INTO sessions (id, owner_id, quiz_id, title, pin, settings, quiz_snapshot, question_count, played_count, player_count, created_at, finished_at) VALUES ('${id}','${owner}',${quiz ? `'${quiz}'` : "NULL"},'Buổi ${id}','111111','{}','${snap}',10,${played},2,${now - daysAgo * DAY - 1000},${now - daysAgo * DAY});`;
const pl = (id, sid, rank, name, mssv, score, correct) => `INSERT INTO players (id, session_id, nickname, student_name, student_id, score, rank, correct_count, answers) VALUES ('${id}','${sid}','${name ? "" : "Ẩn danh"}','${name}','${mssv}',${score},${rank},${correct},'[]');`;
runSql([
  "DELETE FROM sessions WHERE id LIKE 'sum-%';",
  sess("sum-1", O1, "sumA", 3, 10), sess("sum-2", O1, "sumA", 2, 10), sess("sum-3", O1, "sumB", 1, 5), sess("sum-x", O2, "sumA", 1, 10),
  pl("sum-1-a", "sum-1", 1, "An Cũ", "21001234", 300, 6), pl("sum-1-b", "sum-1", 2, "Bình", "dh02", 200, 4),
  pl("sum-2-a", "sum-2", 1, "Nguyễn Văn An", "21001234", 500, 8),
  pl("sum-3-b", "sum-3", 1, "Bình", "DH02", 100, 5), pl("sum-3-z", "sum-3", 2, "", "", 50, 1),
  pl("sum-x-a", "sum-x", 1, "Người Khác", "99999999", 900, 9),
].join("\n"));

// Các kịch bản khác dùng chung cơ sở dữ liệu nên không khẳng định tổng/số buổi khi không lọc; chỉ kiểm tra phần của dữ liệu mẫu.
let d = await (await call(K1, "/api/students/summary?limit=60")).json();
check(["sum-3", "sum-2", "sum-1"].every((id) => d.sessions.some((s) => s.id === id)), "thiếu buổi mẫu trong danh sách: " + JSON.stringify(d.sessions.map((s) => s.id)));
check(d.sessions.findIndex((s) => s.id === "sum-3") < d.sessions.findIndex((s) => s.id === "sum-2") && d.sessions.findIndex((s) => s.id === "sum-2") < d.sessions.findIndex((s) => s.id === "sum-1"), "buổi phải xếp mới nhất trước");
check(!d.sessions.some((s) => s.id === "sum-x"), "không được lẫn buổi của giảng viên khác");
const an0 = d.students.find((s) => s.sid === "21001234"), bi0 = d.students.find((s) => s.sid === "DH02");
check(an0 && an0.scores["sum-1"] === 300 && an0.scores["sum-2"] === 500 && an0.scores["sum-3"] === undefined, "điểm từng buổi của An sai: " + JSON.stringify(an0?.scores));
check(bi0 && bi0.scores["sum-1"] === 200 && bi0.scores["sum-3"] === 100, "MSSV chữ thường/hoa phải gộp: " + JSON.stringify(bi0?.scores));
check(an0 && an0.name === "Nguyễn Văn An", "họ tên phải lấy ở buổi gần nhất: " + an0?.name);
check(!JSON.stringify(d).includes("99999999"), "không được lộ dữ liệu của giảng viên khác");
check(d.students.every((s, i, a) => i === 0 || a[i - 1].total >= s.total), "phải sắp theo tổng điểm giảm dần");

// Lọc theo từng đề: dữ liệu ở đây tách biệt hoàn toàn nên kiểm tra được con số cụ thể
d = await (await call(K1, "/api/students/summary?quizId=sumA")).json();
check(d.sessions.length === 2 && d.students.length === 2, "đề sumA: 2 buổi, 2 sinh viên: " + JSON.stringify([d.sessions.map((s) => s.id), d.students.map((s) => s.sid)]));
const an = d.students.find((s) => s.sid === "21001234"), binh = d.students.find((s) => s.sid === "DH02");
check(an && an.total === 800 && an.attended === 2 && an.missed === 0 && an.avg === 400, "An sai: " + JSON.stringify(an));
check(an && an.pctCorrect === 70, "tỉ lệ đúng của An phải 70% (14/20): " + an?.pctCorrect);
check(binh && binh.total === 200 && binh.attended === 1 && binh.missed === 1, "Bình sai: " + JSON.stringify(binh));
check(d.students[0].sid === "21001234", "sắp theo tổng điểm giảm dần");
d = await (await call(K1, "/api/students/summary?quizId=sumB")).json();
check(d.sessions.length === 1 && d.students.length === 1 && d.students[0].sid === "DH02" && d.students[0].total === 100, "đề sumB sai (dòng không MSSV phải bị bỏ): " + JSON.stringify(d.students));
d = await (await call(K1, "/api/students/summary?quizId=khong-co")).json();
check(d.sessions.length === 0 && d.students.length === 0, "đề không có buổi nào phải rỗng");
check((await call(K1, "/api/students/summary?quizId=a%27b")).status === 400, "quizId lạ phải 400");
d = await (await call(K1, "/api/students/summary?limit=1")).json();
check(d.sessions.length === 1, "limit=1 phải cho 1 buổi");

// ẩn danh một buổi thì buổi đó không còn được gộp
await call(K1, "/api/sessions/sum-1", "PATCH", { anonymize: true });
d = await (await call(K1, "/api/students/summary?quizId=sumA")).json();
check(d.students.length === 1 && d.students[0].sid === "21001234" && d.students[0].total === 500, "buổi đã ẩn danh không được tính: " + JSON.stringify(d.students.map((s) => [s.sid, s.total])));
const list = (await (await call(K1, "/api/sessions")).json()).sessions;
check(list.find((s) => s.id === "sum-1")?.quiz_id === "sumA", "danh sách buổi phải có quiz_id");

runSql("DELETE FROM sessions WHERE id LIKE 'sum-%';");
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Tất cả kiểm tra đạt");
process.exit(problems.length ? 1 : 0);

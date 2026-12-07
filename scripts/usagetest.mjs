// Kiểm tra /api/usage: ước tính mức dùng hôm nay từ bảng sessions (cần npm run dev đang chạy, đã áp migration).
import { execSync } from "node:child_process";
// Khi chạy qua `npm run e2e`, dữ liệu thử nằm ở thư mục riêng (E2E_STATE); chạy tay với `npm run dev` thì dùng dữ liệu mặc định.
const PERSIST = process.env.E2E_STATE ? ` --persist-to "${process.env.E2E_STATE}"` : "";
const HTTP = process.env.BASE ?? "http://localhost:8787";
const K = process.env.HOST_SECRET ?? "dev-secret";
const problems = [];
const check = (c, m) => { if (!c) problems.push(m); };
const usage = async () => (await fetch(HTTP + "/api/usage", { headers: { authorization: `Bearer ${K}` } })).json();
const sql = (q) => execSync(`npx wrangler d1 execute quiz-db --local${PERSIST} --command "${q.replace(/"/g, '\\"')}"`, { stdio: "pipe" });
const ins = (id, mode, players, played, finished) => sql(`INSERT INTO sessions (id, owner_id, title, pin, settings, quiz_snapshot, question_count, played_count, player_count, created_at, finished_at) VALUES ('${id}', 'teacher', 't', '000000', json_object('mode','${mode}'), '[]', ${played}, ${played}, ${players}, ${finished}, ${finished})`);
const now = Date.now();
const dayStart = Math.floor(now / 86400000) * 86400000;

const unauth = await fetch(HTTP + "/api/usage");
check(unauth.status === 401, "không có mã giảng viên phải bị từ chối, nhận " + unauth.status);

sql("DELETE FROM sessions WHERE id LIKE 'usagetest-%'");
const base = await usage();
check(base.available === true && base.limit === 100000, "thiếu limit/available: " + JSON.stringify(base));
check(base.resetAt === dayStart + 86400000, "resetAt phải là 00:00 UTC kế tiếp");

ins("usagetest-1", "live", 70, 20, now - 1000);
ins("usagetest-2", "self", 70, 20, now - 2000);
ins("usagetest-old", "live", 500, 50, dayStart - 3600_000); // hôm qua: không tính
const u1 = await usage();
const expectAdd = Math.ceil(1.2 * 70 * 20 + 2 * 70 + 3 * 20 + 10) + Math.ceil(2.2 * 70 * 20 + 2 * 70 + 3 * 20 + 10);
check(u1.used - base.used === expectAdd, `used tăng ${u1.used - base.used}, mong ${expectAdd} (cả lớp + tự làm, bỏ hôm qua)`);
check(u1.sessions - base.sessions === 2, "đếm buổi sai");
check(u1.pct === Math.round((u1.used / 100000) * 1000) / 10, "pct không khớp");
check(u1.level === "ok", "mức phải là ok khi dùng ít: " + u1.level);

// đẩy lên mức cảnh báo và nguy hiểm
ins("usagetest-big1", "self", 200, 100, now - 3000); // ~44.8k
ins("usagetest-big2", "self", 200, 100, now - 4000);
const u2 = await usage();
check(u2.level === "warn" || u2.level === "danger", "phải cảnh báo khi >60%: " + u2.pct + " " + u2.level);
ins("usagetest-big3", "self", 100, 100, now - 5000);
const u3 = await usage();
check(u3.level === "danger" && u3.pct >= 90, "phải nguy hiểm khi >=90%: " + u3.pct);
// settings hỏng không làm sập
sql(`INSERT INTO sessions (id, owner_id, title, pin, settings, quiz_snapshot, question_count, played_count, player_count, created_at, finished_at) VALUES ('usagetest-bad', 'teacher', 't', '000000', 'not json', '[]', 5, 0, 10, ${now}, ${now})`);
const u4 = await usage();
check(u4.available && u4.used > u3.used, "settings hỏng phải tính như cả lớp, không lỗi");
sql("DELETE FROM sessions WHERE id LIKE 'usagetest-%'");
const end = await usage();
check(end.used === base.used, "dọn xong phải về như cũ");
if (problems.length) { console.log("LỖI:\n- " + problems.join("\n- ")); process.exit(1); }
console.log("OK: /api/usage đạt", JSON.stringify({ cơSở: base.used, saiHạn: u3.pct }));

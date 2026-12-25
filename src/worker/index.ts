import { summarizeStudents } from "../shared/summary";
import { Room } from "./room";
import { ownerOf, signSession, teacherOf } from "./teachers";
import { guardClear, guardKey, guardTake } from "./loginGuard";
import { netOf, PinGuard } from "../shared/ratelimit";
import { validateQuiz } from "../shared/quiz";
import { cleanTags, fold, quizSearchText } from "../shared/text";
import { aggregateDeck, sessionStat, type PlayerRow } from "../shared/stats";
import { ROSTER_MAX_PER_OWNER, ROSTER_MAX_STUDENTS, ROSTER_NAME_MAX, absentStudents, type RosterStudent } from "../shared/roster";
import { cleanName, cleanSid } from "../shared/identity";
import { DAILY_ROWS_LIMIT, estimateRows, levelOf, nextReset, pctOf, utcDayStart } from "../shared/usage";
export { Room };

export interface Env {
  ROOM: DurableObjectNamespace;
  DB?: D1Database; // kho bộ đề + báo cáo; thiếu thì vẫn chơi được nhưng không lưu
  HOST_SECRET?: string; // mã giảng viên 1 (TẠM THỜI; sẽ thay bằng đăng nhập Google)
  HOST_SECRET_2?: string; // mã giảng viên 2 (tùy chọn). Tối đa 2 giảng viên
  RETENTION_DAYS?: string; // số ngày giữ báo cáo (họ tên, MSSV) và danh sách lớp; quá hạn tự xóa. Mặc định 365; "0" = giữ đến khi giảng viên xóa
  PURGE_INTERVAL_MIN?: string; // chu kỳ dọn dữ liệu quá hạn (phút, mặc định 360); chỉ đặt 0 trong bộ kiểm thử
  LOGIN_MAX_FAILS?: string; // số lần nhập sai mã giảng viên trước khi khóa 15 phút (mặc định 8)
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const tooMany = (wait: number) => new Response(JSON.stringify({ error: "too_many_attempts", retryAfter: wait }), { status: 429, headers: { "content-type": "application/json", "retry-after": String(wait) } });

function randomPin(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, "0");
}

const noDb = () => json({ error: "no_database", message: "Chưa cấu hình cơ sở dữ liệu D1." }, 503);
const cleanTitle = (t: unknown, fallback: string) => {
  const v = typeof t === "string" ? t.trim().replace(/\s+/g, " ").slice(0, 120) : "";
  return v || fallback;
};
/** Danh mục (môn học): chuỗi rỗng là hợp lệ (= chưa phân loại); không phải chuỗi thì trả null. */
const cleanCategory = (c: unknown): string | null => (typeof c === "string" ? c.trim().replace(/\s+/g, " ").slice(0, 40) : null);

/** Số ngày giữ dữ liệu cá nhân (báo cáo, danh sách lớp). 0 = không tự xóa. */
export function retentionDays(env: { RETENTION_DAYS?: string }): number {
  const raw = env.RETENTION_DAYS;
  if (raw === undefined || raw === "") return 365;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 3650 ? n : 365;
}

const pinGuard = new PinGuard();

let lastPurge = 0;
/** Xóa báo cáo và danh sách lớp quá hạn lưu. Chạy tối đa 6 giờ một lần mỗi tiến trình, khi giảng viên dùng hệ thống (không cần lịch chạy riêng). */
async function purgeExpired(env: Env): Promise<void> {
  const days = retentionDays(env);
  const every = env.PURGE_INTERVAL_MIN !== undefined && /^\d+$/.test(env.PURGE_INTERVAL_MIN) ? Number(env.PURGE_INTERVAL_MIN) : 360;
  if (!env.DB || days === 0 || Date.now() - lastPurge < every * 60 * 1000) return;
  lastPurge = Date.now();
  const cutoff = Date.now() - days * 24 * 3600 * 1000;
  try {
    await env.DB.prepare("DELETE FROM sessions WHERE finished_at < ?").bind(cutoff).run(); // người chơi xóa theo (ON DELETE CASCADE)
    await env.DB.prepare("DELETE FROM rosters WHERE updated_at < ?").bind(cutoff).run();
  } catch { /* chưa có bảng hoặc lỗi tạm: lần sau thử lại */ }
}

/** Kiểm tra lại danh sách lớp phía máy chủ (không tin giao diện): tên, từng MSSV/họ tên, trùng MSSV, số lượng. */
function cleanRoster(nameRaw: unknown, studentsRaw: unknown): { name: string; students: RosterStudent[] } | { error: string } {
  const name = typeof nameRaw === "string" ? nameRaw.trim().replace(/\s+/g, " ").slice(0, ROSTER_NAME_MAX) : "";
  if (!name) return { error: "invalid_name" };
  if (!Array.isArray(studentsRaw) || studentsRaw.length === 0) return { error: "empty_roster" };
  if (studentsRaw.length > ROSTER_MAX_STUDENTS) return { error: "too_many_students" };
  const seen = new Set<string>();
  const students: RosterStudent[] = [];
  for (const x of studentsRaw as { sid?: unknown; name?: unknown }[]) {
    const sid = cleanSid(x?.sid), nm = cleanName(x?.name);
    if (!sid || !nm) return { error: "invalid_student" };
    if (seen.has(sid)) return { error: "duplicate_sid" };
    seen.add(sid);
    students.push({ sid, name: nm });
  }
  return { name, students };
}

async function teacherApi(req: Request, url: URL, env: Env, OWNER: string): Promise<Response | null> {
  const db = env.DB;
  const path = url.pathname;
  const method = req.method;
  await purgeExpired(env); // dọn dữ liệu quá hạn lưu (thực chất chỉ chạy vài giờ một lần)

  // Kiểm tra phiên còn hiệu lực (trang giảng viên gọi khi mở)
  if (path === "/api/me" && method === "GET") return json({ owner: OWNER });

  // Tạo phòng. Có thể kèm tên đề và id đề trong kho để báo cáo ghi đúng tên.
  if (path === "/api/rooms" && method === "POST") {
    const body = (await req.json().catch(() => ({}))) as { quiz?: unknown; settings?: unknown; title?: unknown; quizId?: unknown; rosterId?: unknown };
    const sessionId = crypto.randomUUID();
    const title = cleanTitle(body.title, "Đề không tên");
    const quizId = typeof body.quizId === "string" ? body.quizId : null;
    // Danh sách lớp (tùy chọn): chỉ sinh viên có trong danh sách (đúng MSSV + họ tên) mới vào được phòng
    let roster: { id: string; name: string; students: RosterStudent[] } | null = null;
    if (typeof body.rosterId === "string" && body.rosterId) {
      if (!db) return noDb();
      const r = await db.prepare("SELECT id, name, students FROM rosters WHERE id = ? AND owner_id = ?").bind(body.rosterId, OWNER).first<{ id: string; name: string; students: string }>();
      if (!r) return json({ error: "roster_not_found" }, 404);
      roster = { id: r.id, name: r.name, students: JSON.parse(r.students) };
      await db.prepare("UPDATE rosters SET updated_at = ? WHERE id = ?").bind(Date.now(), r.id).run(); // dùng lại thì gia hạn thời hạn lưu
    }
    for (let attempt = 0; attempt < 10; attempt++) {
      const pin = randomPin();
      const stub = env.ROOM.get(env.ROOM.idFromName(pin));
      const res = await stub.fetch("https://room/init", {
        method: "POST",
        body: JSON.stringify({ quiz: body.quiz, settings: body.settings, roster, meta: { sessionId, ownerId: OWNER, quizId, title, pin, createdAt: Date.now() } }),
      });
      if (res.status === 409) continue; // PIN đang được dùng
      if (!res.ok) return new Response(res.body, { status: res.status });
      pinGuard.seen("", pin, true);
      return json({ pin });
    }
    return json({ error: "no_pin_available" }, 503);
  }

  // Phòng còn không? (trang giảng viên dùng khi không nối được: 404 = phòng đã hết hạn, lỗi mạng = chỉ là mạng yếu). Cần đăng nhập để không thành chỗ dò PIN.
  const st = path.match(/^\/api\/rooms\/(\d{6})\/status$/);
  if (st && method === "GET") {
    const res = await env.ROOM.get(env.ROOM.idFromName(st[1])).fetch("https://room/status");
    return new Response(res.body, { status: res.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }

  // ----- Kho bộ đề -----
  const TRASH_MS = 30 * 24 * 3600 * 1000; // đề trong thùng rác được giữ 30 ngày
  const MAX_QUIZZES = 500;
  type QuizRow = { id: string; title: string; category: string; tags: string; questions: string; updated_at: number };
  const tagsOf = (raw: string): string[] => {
    try { return cleanTags(JSON.parse(raw)) ?? []; } catch { return []; }
  };
  const activeCount = async () =>
    (await db!.prepare("SELECT COUNT(*) AS n FROM quizzes WHERE owner_id = ? AND deleted_at IS NULL").bind(OWNER).first<{ n: number }>())?.n ?? 0;

  if (path === "/api/quizzes" && method === "GET") {
    if (!db) return noDb();
    // Gồm cả đề trong thùng rác (còn hạn) để giao diện hiện số lượng; nx = chưa lập chỉ mục tìm kiếm
    const { results } = await db
      .prepare("SELECT id, title, category, tags, question_count, updated_at, deleted_at, (search_text = '') AS nx FROM quizzes WHERE owner_id = ? AND (deleted_at IS NULL OR deleted_at > ?) ORDER BY updated_at DESC LIMIT 600")
      .bind(OWNER, Date.now() - TRASH_MS)
      .all<Record<string, unknown>>();
    // Số lần đã chơi + lần chơi gần nhất của từng đề (một truy vấn gộp theo chỉ mục sessions_quiz_idx)
    const played = new Map<string, { n: number; last: number }>();
    try {
      const g = await db
        .prepare("SELECT quiz_id, COUNT(*) AS n, MAX(finished_at) AS last FROM sessions WHERE owner_id = ? AND quiz_id IS NOT NULL GROUP BY quiz_id")
        .bind(OWNER)
        .all<{ quiz_id: string; n: number; last: number }>();
      for (const r of g.results) played.set(r.quiz_id, { n: r.n, last: r.last });
    } catch { /* thiếu bảng/chỉ mục thì bỏ qua: danh sách vẫn dùng được */ }
    return json({ quizzes: results.map((q) => ({ ...q, plays: played.get(String(q.id))?.n ?? 0, last_played: played.get(String(q.id))?.last ?? null })) });
  }
  // Thống kê của một đề từ các buổi đã chơi (tối đa 20 buổi gần nhất)
  const stm = path.match(/^\/api\/quizzes\/([\w-]{1,64})\/stats$/);
  if (stm && method === "GET") {
    if (!db) return noDb();
    const own = await db.prepare("SELECT id, title FROM quizzes WHERE id = ? AND owner_id = ?").bind(stm[1], OWNER).first<{ id: string; title: string }>();
    if (!own) return json({ error: "not_found" }, 404);
    const { results: ses } = await db
      .prepare("SELECT id, finished_at, played_count, quiz_snapshot FROM sessions WHERE owner_id = ? AND quiz_id = ? ORDER BY finished_at DESC LIMIT 20")
      .bind(OWNER, stm[1])
      .all<{ id: string; finished_at: number; played_count: number; quiz_snapshot: string }>();
    const stats = [];
    if (ses.length) {
      const { results: pl } = await db
        .prepare(`SELECT session_id, score, time_ms, answers FROM players WHERE session_id IN (${ses.map(() => "?").join(",")})`)
        .bind(...ses.map((x) => x.id))
        .all<{ session_id: string; score: number; time_ms: number; answers: string }>();
      const by = new Map<string, PlayerRow[]>();
      for (const r of pl) {
        let answers: PlayerRow["answers"] = [];
        try { answers = JSON.parse(r.answers); } catch { /* dòng hỏng: coi như chưa trả lời */ }
        (by.get(r.session_id) ?? by.set(r.session_id, []).get(r.session_id)!).push({ score: r.score, timeMs: r.time_ms, answers: Array.isArray(answers) ? answers : [] });
      }
      for (const x of ses) {
        let prompts: string[] = [];
        try { prompts = (JSON.parse(x.quiz_snapshot) as { prompt?: unknown }[]).map((q) => String(q?.prompt ?? "")); } catch { /* bỏ qua */ }
        stats.push(sessionStat({ id: x.id, finishedAt: x.finished_at, played: x.played_count }, prompts, by.get(x.id) ?? []));
      }
    }
    const agg = aggregateDeck(stats);
    return json({ title: own.title, ...agg, truncated: ses.length >= 20 });
  }
  if (path === "/api/quizzes" && method === "POST") {
    if (!db) return noDb();
    const body = (await req.json().catch(() => ({}))) as { title?: unknown; questions?: unknown; category?: unknown; tags?: unknown };
    const questions = validateQuiz(body.questions);
    if (!questions) return json({ error: "invalid_quiz" }, 400);
    if ((await activeCount()) >= MAX_QUIZZES) return json({ error: "too_many_quizzes" }, 400);
    const id = crypto.randomUUID();
    const now = Date.now();
    const title = cleanTitle(body.title, "Đề không tên");
    const category = cleanCategory(body.category) ?? "";
    const tags = cleanTags(body.tags) ?? [];
    await db
      .prepare("INSERT INTO quizzes (id, owner_id, title, category, tags, questions, search_text, question_count, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .bind(id, OWNER, title, category, JSON.stringify(tags), JSON.stringify(questions), quizSearchText(title, category, tags, questions), questions.length, now, now)
      .run();
    return json({ id });
  }
  // Tìm trong nội dung đề (bỏ dấu, không phân biệt hoa thường; mọi từ phải có mặt). Trả về id các đề khớp.
  if (path === "/api/quizzes/search" && method === "GET") {
    if (!db) return noDb();
    const words = fold(url.searchParams.get("q") ?? "").split(" ").filter((w) => w.length > 0).slice(0, 6);
    if (words.length === 0 || words.join("").length < 2) return json({ ids: [] });
    const like = (w: string) => `%${w.replace(/[\\%_]/g, "\\$&")}%`;
    const { results } = await db
      .prepare(`SELECT id FROM quizzes WHERE owner_id = ? AND deleted_at IS NULL AND search_text <> '' ${words.map(() => "AND search_text LIKE ? ESCAPE '\\'").join(" ")} LIMIT 300`)
      .bind(OWNER, ...words.map(like))
      .all<{ id: string }>();
    return json({ ids: results.map((r) => r.id) });
  }
  // Lập chỉ mục tìm kiếm cho các đề cũ, mỗi lần một ít để không quá tải; giao diện tự gọi lặp lại cho đến khi remaining = 0
  if (path === "/api/quizzes/reindex" && method === "POST") {
    if (!db) return noDb();
    const { results } = await db
      .prepare("SELECT id, title, category, tags, questions FROM quizzes WHERE owner_id = ? AND search_text = '' LIMIT 8")
      .bind(OWNER)
      .all<QuizRow>();
    const stmts: D1PreparedStatement[] = [];
    for (const r of results) {
      let text = " ";
      try {
        const qs = validateQuiz(JSON.parse(r.questions));
        if (qs) text = quizSearchText(r.title, r.category, tagsOf(r.tags), qs) || " ";
      } catch { /* đề hỏng: để dấu cách để không lặp lại mãi */ }
      stmts.push(db.prepare("UPDATE quizzes SET search_text = ? WHERE id = ? AND owner_id = ?").bind(text, r.id, OWNER));
    }
    if (stmts.length) await db.batch(stmts);
    const left = await db.prepare("SELECT COUNT(*) AS n FROM quizzes WHERE owner_id = ? AND search_text = ''").bind(OWNER).first<{ n: number }>();
    return json({ remaining: left?.n ?? 0 });
  }
  // Đổi tên danh mục (to rỗng = bỏ danh mục, đề về "chưa phân loại")
  if (path === "/api/categories/rename" && method === "POST") {
    if (!db) return noDb();
    const body = (await req.json().catch(() => ({}))) as { from?: unknown; to?: unknown };
    const from = cleanCategory(body.from);
    const to = cleanCategory(body.to);
    if (!from || to === null) return json({ error: "invalid_category" }, 400);
    // search_text giữ nguyên (tên danh mục cũ vẫn tìm được đến lần lưu kế tiếp); không ảnh hưởng đến lọc theo danh mục
    const r = await db.prepare("UPDATE quizzes SET category = ? WHERE category = ? AND owner_id = ?").bind(to, from, OWNER).run();
    return json({ changed: r.meta.changes ?? 0 });
  }
  // Dọn sạch thùng rác (xóa vĩnh viễn)
  if (path === "/api/trash/empty" && method === "POST") {
    if (!db) return noDb();
    const r = await db.prepare("DELETE FROM quizzes WHERE owner_id = ? AND deleted_at IS NOT NULL").bind(OWNER).run();
    return json({ removed: r.meta.changes ?? 0 });
  }
  const act = path.match(/^\/api\/quizzes\/([\w-]{1,64})\/(restore|copy)$/);
  if (act && method === "POST") {
    if (!db) return noDb();
    const id = act[1];
    if (act[2] === "restore") {
      if ((await activeCount()) >= MAX_QUIZZES) return json({ error: "too_many_quizzes" }, 400);
      const r = await db.prepare("UPDATE quizzes SET deleted_at = NULL WHERE id = ? AND owner_id = ? AND deleted_at > ?").bind(id, OWNER, Date.now() - TRASH_MS).run();
      return r.meta.changes ? json({ id }) : json({ error: "not_found" }, 404);
    }
    // Nhân bản: bản sao nằm cùng danh mục, thêm " (bản sao)" vào tên
    if ((await activeCount()) >= MAX_QUIZZES) return json({ error: "too_many_quizzes" }, 400);
    const row = await db.prepare("SELECT title, category, tags, questions, search_text, question_count FROM quizzes WHERE id = ? AND owner_id = ? AND deleted_at IS NULL").bind(id, OWNER).first<{ title: string; category: string; tags: string; questions: string; search_text: string; question_count: number }>();
    if (!row) return json({ error: "not_found" }, 404);
    const nid = crypto.randomUUID();
    const now = Date.now();
    const suffix = " (bản sao)";
    await db
      .prepare("INSERT INTO quizzes (id, owner_id, title, category, tags, questions, search_text, question_count, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .bind(nid, OWNER, row.title.slice(0, 120 - suffix.length) + suffix, row.category, row.tags, row.questions, row.search_text, row.question_count, now, now)
      .run();
    return json({ id: nid });
  }
  const qm = path.match(/^\/api\/quizzes\/([\w-]{1,64})$/);
  if (qm) {
    if (!db) return noDb();
    const id = qm[1];
    if (method === "GET") {
      const row = await db.prepare("SELECT id, title, category, tags, questions, updated_at FROM quizzes WHERE id = ? AND owner_id = ? AND deleted_at IS NULL").bind(id, OWNER).first<QuizRow>();
      if (!row) return json({ error: "not_found" }, 404);
      return json({ id: row.id, title: row.title, category: row.category, tags: tagsOf(row.tags), updated_at: row.updated_at, questions: JSON.parse(row.questions) });
    }
    if (method === "PATCH") {
      // chỉ đổi danh mục và/hoặc thẻ, không đụng nội dung đề
      const body = (await req.json().catch(() => ({}))) as { category?: unknown; tags?: unknown };
      const cat = body.category === undefined ? undefined : cleanCategory(body.category);
      const tags = body.tags === undefined ? undefined : cleanTags(body.tags);
      if (cat === null || tags === null || (cat === undefined && tags === undefined)) return json({ error: "invalid_category" }, 400);
      const r = await db
        .prepare("UPDATE quizzes SET category = COALESCE(?, category), tags = COALESCE(?, tags), search_text = CASE WHEN ? THEN '' ELSE search_text END WHERE id = ? AND owner_id = ? AND deleted_at IS NULL")
        .bind(cat ?? null, tags === undefined ? null : JSON.stringify(tags), tags !== undefined || cat !== undefined ? 1 : 0, id, OWNER)
        .run();
      return r.meta.changes ? json({ id }) : json({ error: "not_found" }, 404);
    }
    if (method === "PUT") {
      const body = (await req.json().catch(() => ({}))) as { title?: unknown; questions?: unknown; category?: unknown; tags?: unknown };
      const questions = validateQuiz(body.questions);
      if (!questions) return json({ error: "invalid_quiz" }, 400);
      const cur = await db.prepare("SELECT category, tags FROM quizzes WHERE id = ? AND owner_id = ? AND deleted_at IS NULL").bind(id, OWNER).first<{ category: string; tags: string }>();
      if (!cur) return json({ error: "not_found" }, 404);
      const title = cleanTitle(body.title, "Đề không tên");
      const category = cleanCategory(body.category) ?? cur.category;
      const tags = cleanTags(body.tags) ?? tagsOf(cur.tags);
      await db
        .prepare("UPDATE quizzes SET title = ?, category = ?, tags = ?, questions = ?, search_text = ?, question_count = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
        .bind(title, category, JSON.stringify(tags), JSON.stringify(questions), quizSearchText(title, category, tags, questions), questions.length, Date.now(), id, OWNER)
        .run();
      return json({ id });
    }
    if (method === "DELETE") {
      if (url.searchParams.get("purge") === "1") {
        // xóa vĩnh viễn: chỉ đề đã nằm trong thùng rác
        await db.prepare("DELETE FROM quizzes WHERE id = ? AND owner_id = ? AND deleted_at IS NOT NULL").bind(id, OWNER).run();
        return json({ ok: true });
      }
      // xóa mềm: chuyển vào thùng rác, đồng thời dọn các đề đã quá hạn
      const now = Date.now();
      await db.batch([
        db.prepare("UPDATE quizzes SET deleted_at = ? WHERE id = ? AND owner_id = ? AND deleted_at IS NULL").bind(now, id, OWNER),
        db.prepare("DELETE FROM quizzes WHERE owner_id = ? AND deleted_at IS NOT NULL AND deleted_at < ?").bind(OWNER, now - TRASH_MS),
      ]);
      return json({ ok: true });
    }
  }

  // ----- Ước tính mức dùng hạn mức miễn phí hôm nay (tính cả giảng viên khác vì chung một tài khoản Cloudflare) -----
  if (path === "/api/usage" && method === "GET") {
    if (!db) return json({ available: false });
    const now = Date.now();
    const { results } = await db
      .prepare("SELECT settings, player_count, played_count, question_count FROM sessions WHERE finished_at >= ?")
      .bind(utcDayStart(now))
      .all<{ settings: string; player_count: number; played_count: number; question_count: number }>();
    let used = 0;
    for (const r of results) {
      let mode: "live" | "self" = "live";
      try { if ((JSON.parse(r.settings) as { mode?: string }).mode === "self") mode = "self"; } catch { /* settings hỏng: coi như cả lớp */ }
      used += estimateRows(mode, r.player_count, r.played_count || r.question_count);
    }
    const pct = pctOf(used);
    return json({ available: true, limit: DAILY_ROWS_LIMIT, used, pct, level: levelOf(pct), sessions: results.length, resetAt: nextReset(now), now });
  }

  // ----- Danh sách lớp (MSSV + họ tên) -----
  if (path === "/api/rosters" && method === "GET") {
    if (!db) return noDb();
    const { results } = await db.prepare("SELECT id, name, student_count, updated_at FROM rosters WHERE owner_id = ? ORDER BY updated_at DESC").bind(OWNER).all<{ id: string; name: string; student_count: number; updated_at: number }>();
    return json({ rosters: results.map((r) => ({ id: r.id, name: r.name, count: r.student_count, updatedAt: r.updated_at })) });
  }
  if (path === "/api/rosters" && method === "POST") {
    if (!db) return noDb();
    const body = (await req.json().catch(() => ({}))) as { name?: unknown; students?: unknown };
    const v = cleanRoster(body.name, body.students);
    if ("error" in v) return json({ error: v.error }, 400);
    const n = await db.prepare("SELECT COUNT(*) AS n FROM rosters WHERE owner_id = ?").bind(OWNER).first<{ n: number }>();
    if ((n?.n ?? 0) >= ROSTER_MAX_PER_OWNER) return json({ error: "too_many_rosters" }, 400);
    const id = crypto.randomUUID();
    const now = Date.now();
    await db.prepare("INSERT INTO rosters (id, owner_id, name, students, student_count, created_at, updated_at) VALUES (?,?,?,?,?,?,?)").bind(id, OWNER, v.name, JSON.stringify(v.students), v.students.length, now, now).run();
    return json({ id, count: v.students.length });
  }
  const rm = path.match(/^\/api\/rosters\/([\w-]{1,64})$/);
  if (rm) {
    if (!db) return noDb();
    if (method === "GET") {
      const r = await db.prepare("SELECT id, name, students, updated_at FROM rosters WHERE id = ? AND owner_id = ?").bind(rm[1], OWNER).first<{ id: string; name: string; students: string; updated_at: number }>();
      if (!r) return json({ error: "not_found" }, 404);
      return json({ id: r.id, name: r.name, students: JSON.parse(r.students), updatedAt: r.updated_at });
    }
    if (method === "PUT") {
      const body = (await req.json().catch(() => ({}))) as { name?: unknown; students?: unknown };
      const v = cleanRoster(body.name, body.students);
      if ("error" in v) return json({ error: v.error }, 400);
      const r = await db.prepare("UPDATE rosters SET name = ?, students = ?, student_count = ?, updated_at = ? WHERE id = ? AND owner_id = ?").bind(v.name, JSON.stringify(v.students), v.students.length, Date.now(), rm[1], OWNER).run();
      if (!r.meta.changes) return json({ error: "not_found" }, 404);
      return json({ id: rm[1], count: v.students.length });
    }
    if (method === "DELETE") {
      await db.prepare("DELETE FROM rosters WHERE id = ? AND owner_id = ?").bind(rm[1], OWNER).run();
      return json({ ok: true });
    }
  }

  // ----- Lịch sử buổi chơi và báo cáo -----
  if (path === "/api/sessions" && method === "GET") {
    if (!db) return noDb();
    const { results } = await db
      .prepare(
        `SELECT s.id, s.quiz_id, s.title, s.pin, s.finished_at, s.played_count, s.question_count, s.player_count,
                (SELECT json_array(ROUND(AVG(score)), AVG(time_ms)) FROM players p WHERE p.session_id = s.id) AS avgs
         FROM sessions s WHERE s.owner_id = ? ORDER BY s.finished_at DESC LIMIT 100`, // một truy vấn con cho cả hai số: tách đôi hoặc JOIN + GROUP BY đều đọc gấp đôi số dòng
      )
      .bind(OWNER)
      .all<Record<string, unknown> & { avgs: string }>();
    return json({ sessions: results.map(({ avgs, ...s }) => { const [avg_score, avg_time_ms] = JSON.parse(avgs); return { ...s, avg_score, avg_time_ms }; }) });
  }
  // Tổng hợp điểm theo MSSV qua các buổi (tùy chọn lọc theo đề). Buổi không có MSSV hoặc đã ẩn danh không gộp được nên bị bỏ qua.
  if (path === "/api/students/summary" && method === "GET") {
    if (!db) return noDb();
    const quizId = url.searchParams.get("quizId") ?? "";
    if (quizId && !/^[\w-]{1,64}$/.test(quizId)) return json({ error: "invalid" }, 400);
    const max = Math.min(60, Math.max(1, parseInt(url.searchParams.get("limit") ?? "30", 10) || 30));
    const q = await db
      .prepare(`SELECT id, title, finished_at, played_count FROM sessions WHERE owner_id = ?${quizId ? " AND quiz_id = ?" : ""} ORDER BY finished_at DESC LIMIT ${max}`)
      .bind(...(quizId ? [OWNER, quizId] : [OWNER]))
      .all<{ id: string; title: string; finished_at: number; played_count: number }>();
    const sessions = q.results.map((r) => ({ id: r.id, title: r.title, finishedAt: r.finished_at, playedCount: r.played_count }));
    if (!sessions.length) return json({ sessions: [], students: [] });
    const marks = sessions.map(() => "?").join(",");
    const pr = await db
      .prepare(`SELECT session_id, student_id, student_name, nickname, score, correct_count, time_ms FROM players WHERE student_id != '' AND session_id IN (${marks})`)
      .bind(...sessions.map((x) => x.id))
      .all<{ session_id: string; student_id: string; student_name: string; nickname: string; score: number; correct_count: number; time_ms: number }>();
    const students = summarizeStudents(sessions, pr.results.map((p) => ({ sessionId: p.session_id, sid: p.student_id, name: p.student_name || p.nickname, score: p.score, correct: p.correct_count, timeMs: p.time_ms })));
    return json({ sessions, students });
  }
  const sm = path.match(/^\/api\/sessions\/([\w-]{1,64})$/);
  if (sm) {
    if (!db) return noDb();
    // Phòng chơi còn giữ họ tên, MSSV tới 24 giờ: xóa ở đó trước, lỗi thì báo cáo vẫn còn để bấm lại
    const forgetRoom = async (pin: string) => { await env.ROOM.get(env.ROOM.idFromName(pin)).fetch("https://room/forget", { method: "POST", body: sm[1] }); };
    if (method === "DELETE") {
      const own = await db.prepare("SELECT pin FROM sessions WHERE id = ? AND owner_id = ?").bind(sm[1], OWNER).first<{ pin: string }>();
      if (own) await forgetRoom(own.pin);
      await db.prepare("DELETE FROM sessions WHERE id = ? AND owner_id = ?").bind(sm[1], OWNER).run();
      return json({ ok: true });
    }
    if (method === "PATCH") {
      // Ẩn danh buổi chơi: xóa họ tên, MSSV, biệt danh và danh sách lớp lưu kèm; giữ điểm và thống kê. Không hoàn lại được.
      const body = (await req.json().catch(() => ({}))) as { anonymize?: unknown };
      if (body.anonymize !== true) return json({ error: "invalid" }, 400);
      const own = await db.prepare("SELECT pin FROM sessions WHERE id = ? AND owner_id = ?").bind(sm[1], OWNER).first<{ pin: string }>();
      if (!own) return json({ error: "not_found" }, 404);
      await forgetRoom(own.pin);
      await db.batch([
        db.prepare("UPDATE players SET student_name = '', student_id = '', nickname = 'Ẩn danh ' || rank WHERE session_id = ?").bind(sm[1]),
        db.prepare("UPDATE sessions SET roster_snapshot = '', anonymized = 1 WHERE id = ?").bind(sm[1]),
      ]);
      return json({ ok: true });
    }
    if (method === "GET") {
      const ses = await db.prepare("SELECT * FROM sessions WHERE id = ? AND owner_id = ?").bind(sm[1], OWNER).first<Record<string, unknown>>();
      if (!ses) return json({ error: "not_found" }, 404);
      const { results } = await db.prepare("SELECT nickname, student_name, student_id, score, rank, best_streak, correct_count, answers, time_ms, flags FROM players WHERE session_id = ? ORDER BY rank").bind(sm[1]).all<{
        nickname: string; student_name: string; student_id: string; score: number; rank: number; best_streak: number; correct_count: number; answers: string; time_ms: number; flags: string;
      }>();
      return json(buildReport(ses, results));
    }
  }
  return null;
}

/** Tín hiệu chống gian lận lưu trong cột flags: away = [số lần rời màn hình, tổng giây, các câu (từ 0)], fast = số câu đúng quá nhanh. */
function parseFlags(raw: string | undefined): { awayCount: number; awaySec: number; awayQs: number[]; fastCount: number; shotCount: number; offCount: number; offSec: number } {
  let f: { away?: [number, number, number[]]; fast?: number; shot?: number; off?: [number, number] } = {};
  try { f = JSON.parse(raw || "{}"); } catch { /* bỏ qua */ }
  return { awayCount: f.away?.[0] ?? 0, awaySec: f.away?.[1] ?? 0, awayQs: (f.away?.[2] ?? []).map((i) => i + 1), fastCount: f.fast ?? 0, shotCount: f.shot ?? 0, offCount: f.off?.[0] ?? 0, offSec: f.off?.[1] ?? 0 };
}

interface StoredAnswer { r: string[]; c: number; ms: number; p: number }
interface StoredQuestion { prompt: string; options: { id: string; text: string }[]; correct: string[]; timeLimitSec: number | null; points: number }

/** Tổng hợp báo cáo: xếp hạng cả lớp + thống kê từng câu (tỉ lệ đúng, thời gian trung bình, mỗi phương án được chọn bao nhiêu lần). */
export function buildReport(ses: Record<string, unknown>, rows: { nickname: string; student_name?: string; student_id?: string; score: number; rank: number; best_streak: number; correct_count: number; answers: string; time_ms: number; flags?: string }[]) {
  const quiz = JSON.parse(String(ses.quiz_snapshot)) as StoredQuestion[];
  const played = Number(ses.played_count);
  const players = rows.map((p) => ({ ...p, answers: JSON.parse(p.answers) as (StoredAnswer | null)[] }));
  let settings: Record<string, unknown> = {};
  try { settings = JSON.parse(String(ses.settings ?? "{}")); } catch { /* bỏ qua */ }
  const questions = quiz.slice(0, played).map((q, i) => {
    const given = players.map((p) => p.answers[i]).filter((a): a is StoredAnswer => !!a);
    const optionCounts: Record<string, number> = {};
    for (const a of given) for (const r of a.r) optionCounts[r] = (optionCounts[r] ?? 0) + 1;
    const correct = given.filter((a) => a.c).length;
    return {
      position: i,
      prompt: q.prompt,
      options: q.options,
      correct: q.correct,
      answered: given.length,
      unanswered: players.length - given.length,
      correctCount: correct,
      pctCorrect: players.length ? Math.round((100 * correct) / players.length) : 0,
      avgSec: given.length ? Math.round(given.reduce((a, x) => a + x.ms, 0) / given.length / 100) / 10 : null,
      optionCounts,
    };
  });
  let roster: { name: string; total: number; absent: RosterStudent[] } | null = null;
  if (ses.roster_name && ses.roster_snapshot) {
    try {
      const list = JSON.parse(String(ses.roster_snapshot)) as RosterStudent[];
      roster = { name: String(ses.roster_name), total: list.length, absent: absentStudents(list, rows.map((p) => p.student_id ?? "")) };
    } catch { /* bỏ qua bản chụp hỏng */ }
  }
  return {
    roster,
    anonymized: !!ses.anonymized,
    session: {
      id: ses.id, title: ses.title, pin: ses.pin, startedAt: ses.started_at, finishedAt: ses.finished_at,
      playedCount: played, questionCount: ses.question_count, playerCount: players.length,
      mode: settings.mode ?? "live", timeBonus: settings.timeBonus !== false, streakBonus: settings.streakBonus !== false, shuffleQuestions: !!settings.shuffleQuestions, shuffleOptions: !!settings.shuffleOptions, trackAway: !!settings.trackAway, shield: !!settings.shield, autoNext: Number(settings.autoNext) || 0, reveal: settings.reveal === "end" || settings.reveal === "never" ? settings.reveal : "now",
    },
    players: players.map((p) => ({
      rank: p.rank, name: p.student_name || p.nickname, studentId: p.student_id ?? "", nickname: p.student_name ? p.nickname : "", score: p.score, timeSec: Math.round(p.time_ms / 100) / 10, correctCount: p.correct_count, bestStreak: p.best_streak,
      unanswered: p.answers.filter((a) => !a).length,
      ...parseFlags(p.flags),
      answers: p.answers,
    })),
    questions,
  };
}

export default {
  // Lịch chạy (triggers.crons trong wrangler.jsonc): dọn dữ liệu quá hạn cả khi không ai mở trang giảng viên
  async scheduled(_event, env): Promise<void> {
    await purgeExpired(env);
  },
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);

    // Thông tin công khai cho màn hình vào phòng của học sinh: thời hạn lưu dữ liệu cá nhân (để báo trước)
    if (url.pathname === "/api/public-config" && req.method === "GET") return json({ retentionDays: retentionDays(env) });

    // Đăng nhập: nhập mã một lần, nhận phiên 30 ngày (trình duyệt không phải giữ mã gốc)
    if (url.pathname === "/api/login" && req.method === "POST") {
      const gk = await guardKey(req);
      const wait = await guardTake(env, gk);
      if (wait > 0) return tooMany(wait);
      const body = (await req.json().catch(() => ({}))) as { key?: unknown };
      const who = await teacherOf(env, body.key);
      const token = who ? await signSession(env, who) : null;
      if (!who || !token) {
        await new Promise((r) => setTimeout(r, 700)); // làm chậm việc dò mã
        return json({ error: "unauthorized" }, 401);
      }
      await guardClear(env, gk);
      return json({ token, owner: who });
    }

    // ---------- API giảng viên (tạm: xác thực bằng HOST_SECRET; sau này là phiên đăng nhập Google) ----------
    if (url.pathname.startsWith("/api/")) {
      const auth = req.headers.get("authorization") ?? "";
      const cred = auth.startsWith("Bearer ") ? auth.slice(7) : "";
      // Phiên ("v1.…") có chữ ký nên không đoán được; chỉ mã gốc dùng làm Bearer (công cụ dòng lệnh) mới có thể bị dò, nên chỉ đếm trường hợp đó
      const guessable = cred !== "" && !cred.startsWith("v1.");
      const gk = guessable ? await guardKey(req) : "";
      if (guessable) { const wait = await guardTake(env, gk); if (wait > 0) return tooMany(wait); }
      const owner = cred ? await ownerOf(env, cred) : null;
      if (!owner) return json({ error: "unauthorized" }, 401);
      if (guessable) await guardClear(env, gk);
      const r = await teacherApi(req, url, env, owner);
      if (r) return r;
    }

    // WebSocket: /ws/<pin>. Danh tính được xác thực bằng tin nhắn đầu tiên bên trong phòng.
    const m = url.pathname.match(/^\/ws\/(\d{6})$/);
    if (m) {
      if (req.headers.get("upgrade") !== "websocket") {
        return new Response("expected websocket", { status: 426 });
      }
      const net = netOf(req.headers.get("cf-connecting-ip") ?? "local");
      if (!pinGuard.take(net, m[1], Date.now())) return new Response("too many attempts", { status: 429 });
      const res = await env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req);
      pinGuard.seen(net, m[1], res.status !== 404);
      return res;
    }

    return new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

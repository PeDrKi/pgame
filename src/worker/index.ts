import { Room } from "./room";
import { ownerOf, signSession, teacherOf } from "./teachers";
import { validateQuiz } from "../shared/quiz";
import { cleanTags, fold, quizSearchText } from "../shared/text";
import { aggregateDeck, sessionStat, type PlayerRow } from "../shared/stats";
import { DAILY_ROWS_LIMIT, estimateRows, levelOf, nextReset, pctOf, utcDayStart } from "../shared/usage";
export { Room };

export interface Env {
  ROOM: DurableObjectNamespace;
  DB?: D1Database; // kho bộ đề + báo cáo; thiếu thì vẫn chơi được nhưng không lưu
  HOST_SECRET?: string; // mã giảng viên 1 (TẠM THỜI; sẽ thay bằng đăng nhập Google)
  HOST_SECRET_2?: string; // mã giảng viên 2 (tùy chọn). Tối đa 2 giảng viên
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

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

async function teacherApi(req: Request, url: URL, env: Env, OWNER: string): Promise<Response | null> {
  const db = env.DB;
  const path = url.pathname;
  const method = req.method;

  // Kiểm tra phiên còn hiệu lực (trang giảng viên gọi khi mở)
  if (path === "/api/me" && method === "GET") return json({ owner: OWNER });

  // Tạo phòng. Có thể kèm tên đề và id đề trong kho để báo cáo ghi đúng tên.
  if (path === "/api/rooms" && method === "POST") {
    const body = (await req.json().catch(() => ({}))) as { quiz?: unknown; settings?: unknown; title?: unknown; quizId?: unknown };
    const sessionId = crypto.randomUUID();
    const title = cleanTitle(body.title, "Đề không tên");
    const quizId = typeof body.quizId === "string" ? body.quizId : null;
    for (let attempt = 0; attempt < 10; attempt++) {
      const pin = randomPin();
      const stub = env.ROOM.get(env.ROOM.idFromName(pin));
      const res = await stub.fetch("https://room/init", {
        method: "POST",
        body: JSON.stringify({ quiz: body.quiz, settings: body.settings, meta: { sessionId, ownerId: OWNER, quizId, title, pin, createdAt: Date.now() } }),
      });
      if (res.status === 409) continue; // PIN đang được dùng
      if (!res.ok) return new Response(res.body, { status: res.status });
      return json({ pin });
    }
    return json({ error: "no_pin_available" }, 503);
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
        .prepare(`SELECT session_id, score, answers FROM players WHERE session_id IN (${ses.map(() => "?").join(",")})`)
        .bind(...ses.map((x) => x.id))
        .all<{ session_id: string; score: number; answers: string }>();
      const by = new Map<string, PlayerRow[]>();
      for (const r of pl) {
        let answers: PlayerRow["answers"] = [];
        try { answers = JSON.parse(r.answers); } catch { /* dòng hỏng: coi như chưa trả lời */ }
        (by.get(r.session_id) ?? by.set(r.session_id, []).get(r.session_id)!).push({ score: r.score, answers: Array.isArray(answers) ? answers : [] });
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

  // ----- Lịch sử buổi chơi và báo cáo -----
  if (path === "/api/sessions" && method === "GET") {
    if (!db) return noDb();
    const { results } = await db
      .prepare(
        `SELECT s.id, s.title, s.pin, s.finished_at, s.played_count, s.question_count, s.player_count,
                (SELECT ROUND(AVG(score)) FROM players p WHERE p.session_id = s.id) AS avg_score
         FROM sessions s WHERE s.owner_id = ? ORDER BY s.finished_at DESC LIMIT 100`,
      )
      .bind(OWNER)
      .all();
    return json({ sessions: results });
  }
  const sm = path.match(/^\/api\/sessions\/([\w-]{1,64})$/);
  if (sm) {
    if (!db) return noDb();
    if (method === "DELETE") {
      await db.prepare("DELETE FROM sessions WHERE id = ? AND owner_id = ?").bind(sm[1], OWNER).run();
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
  return {
    session: {
      id: ses.id, title: ses.title, pin: ses.pin, startedAt: ses.started_at, finishedAt: ses.finished_at,
      playedCount: played, questionCount: ses.question_count, playerCount: players.length,
      mode: settings.mode ?? "live", shuffleQuestions: !!settings.shuffleQuestions, shuffleOptions: !!settings.shuffleOptions, trackAway: !!settings.trackAway, shield: !!settings.shield, autoNext: Number(settings.autoNext) || 0, reveal: settings.reveal === "end" || settings.reveal === "never" ? settings.reveal : "now",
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
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);

    // Đăng nhập: nhập mã một lần, nhận phiên 30 ngày (trình duyệt không phải giữ mã gốc)
    if (url.pathname === "/api/login" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as { key?: unknown };
      const who = await teacherOf(env, body.key);
      const token = who ? await signSession(env, who) : null;
      if (!who || !token) {
        await new Promise((r) => setTimeout(r, 700)); // làm chậm việc dò mã
        return json({ error: "unauthorized" }, 401);
      }
      return json({ token, owner: who });
    }

    // ---------- API giảng viên (tạm: xác thực bằng HOST_SECRET; sau này là phiên đăng nhập Google) ----------
    if (url.pathname.startsWith("/api/") && !/^\/api\/rooms\/\d{6}\/status$/.test(url.pathname)) {
      const auth = req.headers.get("authorization") ?? "";
      const owner = auth.startsWith("Bearer ") ? await ownerOf(env, auth.slice(7)) : null;
      if (!owner) return json({ error: "unauthorized" }, 401);
      const r = await teacherApi(req, url, env, owner);
      if (r) return r;
    }

    // Phòng còn không? (trang giảng viên dùng khi không nối được: 404 = phòng đã hết hạn, lỗi mạng = chỉ là mạng yếu)
    const st = url.pathname.match(/^\/api\/rooms\/(\d{6})\/status$/);
    if (st && req.method === "GET") {
      const res = await env.ROOM.get(env.ROOM.idFromName(st[1])).fetch("https://room/status");
      return new Response(res.body, { status: res.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    }

    // WebSocket: /ws/<pin>. Danh tính được xác thực bằng tin nhắn đầu tiên bên trong phòng.
    const m = url.pathname.match(/^\/ws\/(\d{6})$/);
    if (m) {
      if (req.headers.get("upgrade") !== "websocket") {
        return new Response("expected websocket", { status: 426 });
      }
      const stub = env.ROOM.get(env.ROOM.idFromName(m[1]));
      return stub.fetch(req);
    }

    return new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

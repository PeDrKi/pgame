import { Room } from "./room";
import { ownerOf, signSession, teacherOf } from "./teachers";
import { validateQuiz } from "../shared/quiz";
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
  if (path === "/api/quizzes" && method === "GET") {
    if (!db) return noDb();
    const { results } = await db
      .prepare("SELECT id, title, category, question_count, updated_at FROM quizzes WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 500")
      .bind(OWNER)
      .all();
    return json({ quizzes: results });
  }
  if (path === "/api/quizzes" && method === "POST") {
    if (!db) return noDb();
    const body = (await req.json().catch(() => ({}))) as { title?: unknown; questions?: unknown; category?: unknown };
    const questions = validateQuiz(body.questions);
    if (!questions) return json({ error: "invalid_quiz" }, 400);
    const count = await db.prepare("SELECT COUNT(*) AS n FROM quizzes WHERE owner_id = ?").bind(OWNER).first<{ n: number }>();
    if ((count?.n ?? 0) >= 500) return json({ error: "too_many_quizzes" }, 400);
    const id = crypto.randomUUID();
    const now = Date.now();
    await db
      .prepare("INSERT INTO quizzes (id, owner_id, title, category, questions, question_count, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)")
      .bind(id, OWNER, cleanTitle(body.title, "Đề không tên"), cleanCategory(body.category) ?? "", JSON.stringify(questions), questions.length, now, now)
      .run();
    return json({ id });
  }
  // Đổi tên danh mục (to rỗng = bỏ danh mục, đề về "chưa phân loại")
  if (path === "/api/categories/rename" && method === "POST") {
    if (!db) return noDb();
    const body = (await req.json().catch(() => ({}))) as { from?: unknown; to?: unknown };
    const from = cleanCategory(body.from);
    const to = cleanCategory(body.to);
    if (!from || to === null) return json({ error: "invalid_category" }, 400);
    const r = await db.prepare("UPDATE quizzes SET category = ? WHERE category = ? AND owner_id = ?").bind(to, from, OWNER).run();
    return json({ changed: r.meta.changes ?? 0 });
  }
  const qm = path.match(/^\/api\/quizzes\/([\w-]{1,64})$/);
  if (qm) {
    if (!db) return noDb();
    const id = qm[1];
    if (method === "GET") {
      const row = await db.prepare("SELECT id, title, category, questions, updated_at FROM quizzes WHERE id = ? AND owner_id = ?").bind(id, OWNER).first<{ id: string; title: string; category: string; questions: string; updated_at: number }>();
      if (!row) return json({ error: "not_found" }, 404);
      return json({ id: row.id, title: row.title, category: row.category, updated_at: row.updated_at, questions: JSON.parse(row.questions) });
    }
    if (method === "PATCH") {
      // chỉ đổi danh mục, không đụng nội dung đề
      const body = (await req.json().catch(() => ({}))) as { category?: unknown };
      const cat = cleanCategory(body.category);
      if (cat === null) return json({ error: "invalid_category" }, 400);
      const r = await db.prepare("UPDATE quizzes SET category = ? WHERE id = ? AND owner_id = ?").bind(cat, id, OWNER).run();
      return r.meta.changes ? json({ id }) : json({ error: "not_found" }, 404);
    }
    if (method === "PUT") {
      const body = (await req.json().catch(() => ({}))) as { title?: unknown; questions?: unknown; category?: unknown };
      const questions = validateQuiz(body.questions);
      if (!questions) return json({ error: "invalid_quiz" }, 400);
      const r = await db
        .prepare("UPDATE quizzes SET title = ?, category = COALESCE(?, category), questions = ?, question_count = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
        .bind(cleanTitle(body.title, "Đề không tên"), cleanCategory(body.category), JSON.stringify(questions), questions.length, Date.now(), id, OWNER)
        .run();
      return r.meta.changes ? json({ id }) : json({ error: "not_found" }, 404);
    }
    if (method === "DELETE") {
      await db.prepare("DELETE FROM quizzes WHERE id = ? AND owner_id = ?").bind(id, OWNER).run();
      return json({ ok: true });
    }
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
      const { results } = await db.prepare("SELECT nickname, score, rank, best_streak, correct_count, answers, time_ms, flags FROM players WHERE session_id = ? ORDER BY rank").bind(sm[1]).all<{
        nickname: string; score: number; rank: number; best_streak: number; correct_count: number; answers: string; time_ms: number; flags: string;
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
export function buildReport(ses: Record<string, unknown>, rows: { nickname: string; score: number; rank: number; best_streak: number; correct_count: number; answers: string; time_ms: number; flags?: string }[]) {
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
      rank: p.rank, nickname: p.nickname, score: p.score, timeSec: Math.round(p.time_ms / 100) / 10, correctCount: p.correct_count, bestStreak: p.best_streak,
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

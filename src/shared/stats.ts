// Thống kê theo từng đề từ các buổi đã chơi (thuần, không phụ thuộc nền tảng, có test).
import { fold } from "./text";

/** Một dòng người chơi như lưu trong D1: answers[i] là null (không trả lời) hoặc {c: 1|0, ms: số mili giây}. */
export interface PlayerRow { score: number; timeMs?: number; answers: ({ c?: number; ms?: number } | null)[] }

export interface QStat { prompt: string; players: number; answered: number; correct: number; ms: number }
export interface SessionStat { id: string; finishedAt: number; players: number; played: number; avgScore: number; avgTimeMs: number; questions: QStat[] }

/** Tính thống kê một buổi từ đề lưu lúc chơi (snapshot) và các dòng người chơi. Câu chưa chơi (buổi kết thúc sớm) không tính. */
export function sessionStat(meta: { id: string; finishedAt: number; played: number }, prompts: string[], rows: PlayerRow[]): SessionStat {
  const played = Math.max(0, Math.min(meta.played, prompts.length));
  const questions: QStat[] = [];
  for (let i = 0; i < played; i++) {
    let answered = 0, correct = 0, ms = 0;
    for (const p of rows) {
      const a = p.answers?.[i];
      if (!a) continue;
      answered++;
      if (a.c) correct++;
      ms += Number(a.ms) || 0;
    }
    questions.push({ prompt: prompts[i], players: rows.length, answered, correct, ms });
  }
  const avgScore = rows.length ? Math.round(rows.reduce((s, p) => s + (Number(p.score) || 0), 0) / rows.length) : 0;
  const avgTimeMs = rows.length ? rows.reduce((s, p) => s + (Number(p.timeMs) || 0), 0) / rows.length : 0;
  return { id: meta.id, finishedAt: meta.finishedAt, players: rows.length, played, avgScore, avgTimeMs, questions };
}

export interface DeckQuestionStat { prompt: string; attempts: number; correct: number; pct: number; sessions: number; avgSec: number | null }
export interface DeckStats {
  sessions: number;
  players: number; // tổng lượt người chơi qua các buổi
  avgPct: number | null; // tỉ lệ đúng chung (câu không trả lời tính là chưa đúng); null nếu chưa có dữ liệu
  avgScore: number | null;
  avgTimeMs: number | null; // thời gian hoàn thành trung bình mỗi người
  lastAt: number | null;
  trend: { id: string; at: number; players: number; pct: number | null }[]; // cũ → mới
  questions: DeckQuestionStat[]; // khó nhất (tỉ lệ đúng thấp nhất) trước
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((1000 * n) / d) / 10 : null);

/**
 * Gộp các buổi của một đề. Câu hỏi gộp theo nội dung đề bài (bỏ dấu, không phân biệt hoa thường), nên đề đã sửa
 * vẫn so sánh được phần câu không đổi; câu đã đổi chữ coi là câu khác.
 */
export function aggregateDeck(sessions: SessionStat[]): DeckStats {
  const sorted = [...sessions].sort((a, b) => a.finishedAt - b.finishedAt);
  const byQ = new Map<string, { prompt: string; attempts: number; correct: number; sessions: number; ms: number; answered: number; at: number }>();
  let players = 0, correctAll = 0, attemptsAll = 0, scoreSum = 0, timeSum = 0;
  const trend: DeckStats["trend"] = [];
  for (const s of sorted) {
    let c = 0, n = 0;
    for (const q of s.questions) {
      c += q.correct; n += q.players;
      const key = fold(q.prompt);
      const cur = byQ.get(key) ?? { prompt: q.prompt, attempts: 0, correct: 0, sessions: 0, ms: 0, answered: 0, at: 0 };
      cur.attempts += q.players; cur.correct += q.correct; cur.sessions++; cur.ms += q.ms; cur.answered += q.answered;
      cur.prompt = q.prompt; // giữ cách viết của lần chơi gần nhất
      byQ.set(key, cur);
    }
    players += s.players; correctAll += c; attemptsAll += n; scoreSum += s.avgScore * s.players; timeSum += s.avgTimeMs * s.players;
    trend.push({ id: s.id, at: s.finishedAt, players: s.players, pct: pct(c, n) });
  }
  const questions = [...byQ.values()]
    .filter((q) => q.attempts > 0)
    .map((q) => ({ prompt: q.prompt, attempts: q.attempts, correct: q.correct, pct: pct(q.correct, q.attempts) ?? 0, sessions: q.sessions, avgSec: q.answered ? Math.round(q.ms / q.answered / 100) / 10 : null }))
    .sort((a, b) => a.pct - b.pct || b.attempts - a.attempts);
  return {
    sessions: sorted.length,
    players,
    avgPct: pct(correctAll, attemptsAll),
    avgScore: players ? Math.round(scoreSum / players) : null,
    avgTimeMs: players ? Math.round(timeSum / players) : null,
    lastAt: sorted.length ? sorted[sorted.length - 1].finishedAt : null,
    trend,
    questions,
  };
}

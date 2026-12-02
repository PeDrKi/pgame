// Kiểm tra đề ở phía server (dùng cho cả tạo phòng và kho bộ đề). Không tin dữ liệu từ trình duyệt.
import { MIN_TIME_LIMIT_SEC, MAX_TIME_LIMIT_SEC, type QuestionType } from "./scoring";

export interface QuizQuestion {
  type: QuestionType;
  prompt: string;
  options: { id: string; text: string }[];
  correct: string[]; // KHÔNG BAO GIỜ gửi xuống học sinh trước reveal
  timeLimitSec: number | null; // null = không giới hạn thời gian
  points: number; // điểm cơ bản
  explanation?: string;
}

export function validateQuiz(raw: unknown): QuizQuestion[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 100) return null;
  const out: QuizQuestion[] = [];
  for (const q of raw as Record<string, unknown>[]) {
    if (!q || typeof q !== "object") return null;
    const type = (q.type ?? "single") as QuestionType;
    if (type !== "single" && type !== "multi") return null;
    if (typeof q.prompt !== "string" || q.prompt.trim().length < 1 || q.prompt.length > 500) return null;

    // Mỗi câu có từ 2 đến 4 phương án
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 4) return null;
    const ids = new Set<string>();
    for (const o of q.options as { id?: unknown; text?: unknown }[]) {
      if (typeof o?.id !== "string" || typeof o?.text !== "string") return null;
      if (o.text.trim().length < 1 || o.text.length > 200 || ids.has(o.id)) return null;
      ids.add(o.id);
    }
    const correct = q.correct;
    if (!Array.isArray(correct) || correct.length < 1 || !correct.every((c) => typeof c === "string" && ids.has(c))) return null;
    if (type === "single" && correct.length !== 1) return null;

    // Thời gian: từ 10 giây trở lên, hoặc null = không giới hạn
    let timeLimitSec: number | null;
    if (q.timeLimitSec === null) timeLimitSec = null;
    else {
      timeLimitSec = q.timeLimitSec === undefined ? 20 : Number(q.timeLimitSec);
      if (!(timeLimitSec >= MIN_TIME_LIMIT_SEC && timeLimitSec <= MAX_TIME_LIMIT_SEC)) return null;
    }
    const points = Number(q.points ?? 100);
    if (!(points >= 0 && points <= 200)) return null;

    out.push({
      type,
      prompt: q.prompt,
      options: q.options as { id: string; text: string }[],
      correct: correct as string[],
      timeLimitSec,
      points,
      explanation: typeof q.explanation === "string" ? q.explanation : undefined,
    });
  }
  return out;
}

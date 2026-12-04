// Logic chấm điểm thuần (không phụ thuộc nền tảng).
// Mỗi câu đúng được: điểm cơ bản + thưởng thời gian + thưởng chuỗi đúng.

export const MIN_TIME_LIMIT_SEC = 10; // thời gian tối thiểu cho một câu
export const MAX_TIME_LIMIT_SEC = 3600; // chặn trên hợp lý khi đặt số giây
export const GRACE_MS = 500; // ân hạn độ trễ mạng trước khi khóa câu
export const MAX_COMPENSATION_MS = 1500; // tối đa bù độ trễ mạng cho mỗi đáp án (mạng yếu không bị thiệt quá nhiều, nhưng cũng không thể gian lận quá 1,5 giây)
export const TIME_BONUS_RATIO = 0.5; // thưởng thời gian tối đa = 50% điểm cơ bản (trả lời ngay tức thì)
export const STREAK_STEP_POINTS = 10; // mỗi câu đúng liên tiếp thêm +10 (từ câu đúng thứ 2)
export const MAX_STREAK_BONUS_STEPS = 5; // tối đa +50

export interface ScoreInput {
  isCorrect: boolean;
  basePoints: number; // điểm cơ bản của câu, ví dụ 100
  timeLimitMs: number | null; // null = không giới hạn thời gian
  elapsedMs: number; // do SERVER tính
  streakBefore: number; // chuỗi đúng trước câu này
  timeBonus: boolean; // bật thưởng thời gian
  streakBonus: boolean; // bật thưởng chuỗi
}

export interface ScoreResult {
  points: number; // tổng = base + timeBonus + streakBonus
  base: number;
  timeBonus: number;
  streakBonus: number;
  streakAfter: number;
  accepted: boolean; // false nếu quá hạn (kể cả ân hạn)
}

const ZERO = { points: 0, base: 0, timeBonus: 0, streakBonus: 0 };

/**
 * Thời gian được tính cho một đáp án khi mạng yếu.
 * Server đo từ lúc gửi câu hỏi đến lúc nhận đáp án (gồm cả độ trễ đi và về). Máy học sinh đo từ lúc nhận câu hỏi đến lúc bấm đáp án.
 * Lấy số của máy học sinh, nhưng không được ít hơn số của server trừ tối đa MAX_COMPENSATION_MS, và không được lớn hơn số của server.
 * Máy học sinh khai thời gian nhỏ bất thường cũng chỉ được bù tối đa MAX_COMPENSATION_MS.
 */
export function creditedElapsed(serverMs: number, clientMs?: unknown): number {
  if (typeof clientMs !== "number" || !Number.isFinite(clientMs) || clientMs < 0) return serverMs;
  return Math.min(serverMs, Math.max(clientMs, serverMs - MAX_COMPENSATION_MS));
}

export function isWithinDeadline(elapsedMs: number, timeLimitMs: number | null): boolean {
  if (!(elapsedMs >= 0)) return false;
  return timeLimitMs === null || elapsedMs <= timeLimitMs + GRACE_MS;
}

export function computeScore(i: ScoreInput): ScoreResult {
  if (!isWithinDeadline(i.elapsedMs, i.timeLimitMs)) {
    return { ...ZERO, streakAfter: 0, accepted: false };
  }
  if (!i.isCorrect) {
    return { ...ZERO, streakAfter: 0, accepted: true };
  }
  const streakAfter = i.streakBefore + 1;
  const base = i.basePoints;

  // Thưởng thời gian: tỉ lệ thời gian còn lại, chặn trong [0,1] vì có ân hạn.
  // Câu không giới hạn thời gian thì không có thưởng này.
  let timeBonus = 0;
  if (i.timeBonus && i.timeLimitMs !== null) {
    const r = Math.min(1, Math.max(0, (i.timeLimitMs - i.elapsedMs) / i.timeLimitMs));
    timeBonus = Math.round(base * TIME_BONUS_RATIO * r);
  }

  const streakBonus = i.streakBonus ? Math.min(streakAfter - 1, MAX_STREAK_BONUS_STEPS) * STREAK_STEP_POINTS : 0;

  return { points: base + timeBonus + streakBonus, base, timeBonus, streakBonus, streakAfter, accepted: true };
}

// ---- So đáp án ----

export type QuestionType = "single" | "multi";

/** Tất cả hoặc không: chọn đủ và đúng mới được tính, không phụ thuộc thứ tự. */
export function judge(response: string[], correct: string[]): boolean {
  const a = [...new Set(response)].sort();
  const b = [...new Set(correct)].sort();
  return a.length === b.length && a.every((v, idx) => v === b[idx]);
}

/** Trả lời đúng nhanh hơn mốc này (mili giây) bị đếm là "quá nhanh": chỉ là tín hiệu tham khảo, không trừ điểm. */
export const FAST_ANSWER_MS = 1000;

// ---- Bù thời gian khi rớt mạng (chế độ tự làm) ----
/** Mất kết nối ngắn hơn mức này thì không bù (đã có MAX_COMPENSATION_MS lo độ trễ mạng). */
export const OFFLINE_MIN_GAP_MS = 2000;
/** Mỗi câu được trả lại tối đa chừng này thời gian đã trôi lúc mất mạng. */
export const OFFLINE_COMP_PER_Q_MS = 15000;
/** Cả buổi được bù tối đa chừng này, để việc cố tình ngắt mạng không thành cách kéo dài giờ làm bài. */
export const OFFLINE_COMP_TOTAL_MS = 90000;

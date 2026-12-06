// Ước tính mức dùng hạn mức miễn phí của Cloudflare (Durable Object: số dòng ghi mỗi ngày).
// Đây là ƯỚC TÍNH từ lịch sử buổi chơi, không phải số liệu đo của Cloudflare: hệ số dưới đây lấy từ
// bài đo trên máy giả lập (70 người: chơi cả lớp 3 câu ≈ 292 dòng; tự làm bài 6 câu ≈ 1054 dòng) và cố ý
// đặt cao hơn một chút để cảnh báo sớm. Hạn mức tính theo ngày UTC, đặt lại lúc 00:00 UTC (07:00 giờ Việt Nam).

export const DAILY_ROWS_LIMIT = 100_000;
export const WARN_PCT = 60;
export const DANGER_PCT = 90;
export type Mode = "live" | "self";
export type UsageLevel = "ok" | "warn" | "danger";

/** Số dòng DO ước tính cho một buổi: `players` người chơi, `questions` câu đã/ sẽ chơi. */
export function estimateRows(mode: Mode, players: number, questions: number): number {
  const p = Math.max(0, Math.floor(players));
  const q = Math.max(0, Math.floor(questions));
  if (p === 0 || q === 0) return p > 0 ? 2 * p + 10 : 0;
  const perPQ = mode === "self" ? 2.2 : 1.2;
  return Math.ceil(perPQ * p * q + 2 * p + 3 * q + 10);
}

export const pctOf = (rows: number) => Math.round((rows / DAILY_ROWS_LIMIT) * 1000) / 10;
export const levelOf = (pct: number): UsageLevel => (pct >= DANGER_PCT ? "danger" : pct >= WARN_PCT ? "warn" : "ok");

/** 00:00 UTC của ngày chứa `ms` (mốc Cloudflare đặt lại hạn mức). */
export const utcDayStart = (ms: number) => Math.floor(ms / 86_400_000) * 86_400_000;
export const nextReset = (ms: number) => utcDayStart(ms) + 86_400_000;

/** Còn khoảng bao nhiêu buổi giống buổi mẫu trước khi chạm hạn mức. */
export const sessionsLeft = (usedRows: number, perSession: number) => (perSession <= 0 ? Infinity : Math.max(0, Math.floor((DAILY_ROWS_LIMIT - usedRows) / perSession)));

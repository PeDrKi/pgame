// Chặn dò mã giảng viên: đếm lần sai theo địa chỉ (băm SHA-256, không lưu IP thật) trong D1; không có D1 thì đếm trong bộ nhớ của Worker (kém bền hơn nhưng vẫn có tác dụng).
import { maxFromEnv, netOf, recordFail, retryAfter, LOGIN_LOCK_SEC, LOGIN_WINDOW_SEC, type Attempt } from "../shared/ratelimit";

export interface GuardEnv { DB?: D1Database; LOGIN_MAX_FAILS?: string }

const mem = new Map<string, Attempt>();
const MEM_MAX = 5000;
const nowSec = () => Math.floor(Date.now() / 1000);

/** Khóa theo địa chỉ máy khách. Cloudflare luôn đặt CF-Connecting-IP; khi chạy máy (không có) dùng chung một khóa "local". */
export async function guardKey(req: Request): Promise<string> {
  const ip = netOf(req.headers.get("cf-connecting-ip") ?? "local");
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`pgame-login\0${ip}`));
  return [...new Uint8Array(h).slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Tính một lần thử TRƯỚC khi so mã, trong một câu lệnh, để gửi dồn nhiều mã cùng lúc cũng chỉ được thử đúng số lần cho phép (đúng mã thì gọi guardClear).
 * Trả về số giây phải chờ nếu đang bị khóa; 0 = được thử. Quy tắc giống recordFail.
 */
export async function guardTake(env: GuardEnv, key: string): Promise<number> {
  const now = nowSec();
  const max = maxFromEnv(env.LOGIN_MAX_FAILS);
  if (env.DB) {
    try {
      const n = "(CASE WHEN locked_until > 0 OR ?2 - first_at >= ?4 THEN 1 ELSE fails + 1 END)"; // hết khóa hoặc quá cửa sổ thì đếm lại từ 1
      const [taken] = await env.DB.batch<{ fails: number }>([
        env.DB.prepare(
          `INSERT INTO login_attempts (ip_hash, fails, first_at, locked_until) VALUES (?1, 1, ?2, CASE WHEN 1 >= ?3 THEN ?2 + ?5 ELSE 0 END)
           ON CONFLICT(ip_hash) DO UPDATE SET fails = ${n}, first_at = CASE WHEN ${n} = 1 THEN ?2 ELSE first_at END, locked_until = CASE WHEN ${n} >= ?3 THEN ?2 + ?5 ELSE 0 END
           WHERE locked_until <= ?2 RETURNING fails`,
        ).bind(key, now, max, LOGIN_WINDOW_SEC, LOGIN_LOCK_SEC),
        env.DB.prepare("DELETE FROM login_attempts WHERE locked_until < ?1 AND first_at < ?2").bind(now, now - LOGIN_WINDOW_SEC), // dọn dòng đã hết hạn để bảng không phình
      ]);
      if (taken.results.length) return 0;
      const r = await env.DB.prepare("SELECT locked_until FROM login_attempts WHERE ip_hash = ?").bind(key).first<{ locked_until: number }>();
      return Math.max(1, (r?.locked_until ?? 0) - now);
    } catch { /* bảng chưa có (chưa áp migration 0008): dùng bộ nhớ */ }
  }
  const cur = mem.get(key);
  const wait = retryAfter(cur, now);
  if (wait > 0) return wait;
  if (mem.size >= MEM_MAX) mem.clear();
  mem.set(key, recordFail(cur, now, max));
  return 0;
}

export async function guardClear(env: GuardEnv, key: string): Promise<void> {
  mem.delete(key);
  if (!env.DB) return;
  try { await env.DB.prepare("DELETE FROM login_attempts WHERE ip_hash = ?").bind(key).run(); } catch { /* bỏ qua */ }
}

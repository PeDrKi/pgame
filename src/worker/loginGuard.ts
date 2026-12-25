// Chặn dò mã giảng viên: đếm lần sai theo địa chỉ (băm SHA-256, không lưu IP thật) trong D1; không có D1 thì đếm trong bộ nhớ của Worker (kém bền hơn nhưng vẫn có tác dụng).
import { maxFromEnv, recordFail, retryAfter, LOGIN_WINDOW_SEC, type Attempt } from "../shared/ratelimit";

export interface GuardEnv { DB?: D1Database; LOGIN_MAX_FAILS?: string }

const mem = new Map<string, Attempt>();
const MEM_MAX = 5000;
const nowSec = () => Math.floor(Date.now() / 1000);

/** Khóa theo địa chỉ máy khách. Cloudflare luôn đặt CF-Connecting-IP; khi chạy máy (không có) dùng chung một khóa "local". */
export async function guardKey(req: Request): Promise<string> {
  const ip = req.headers.get("cf-connecting-ip") ?? "local";
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`pgame-login\0${ip}`));
  return [...new Uint8Array(h).slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function load(env: GuardEnv, key: string): Promise<Attempt | null> {
  if (env.DB) {
    try {
      const r = await env.DB.prepare("SELECT fails, first_at, locked_until FROM login_attempts WHERE ip_hash = ?").bind(key).first<{ fails: number; first_at: number; locked_until: number }>();
      return r ? { fails: r.fails, firstAt: r.first_at, lockedUntil: r.locked_until } : null;
    } catch { /* bảng chưa có (chưa áp migration 0008): dùng bộ nhớ */ }
  }
  return mem.get(key) ?? null;
}

/** Số giây phải chờ nếu địa chỉ này đang bị khóa; 0 = được thử. */
export async function guardWait(env: GuardEnv, key: string): Promise<number> {
  return retryAfter(await load(env, key), nowSec());
}

export async function guardFail(env: GuardEnv, key: string): Promise<void> {
  const now = nowSec();
  const next = recordFail(await load(env, key), now, maxFromEnv(env.LOGIN_MAX_FAILS));
  if (env.DB) {
    try {
      await env.DB.prepare("INSERT INTO login_attempts (ip_hash, fails, first_at, locked_until) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(ip_hash) DO UPDATE SET fails = ?2, first_at = ?3, locked_until = ?4").bind(key, next.fails, next.firstAt, next.lockedUntil).run();
      // dọn dần các dòng đã hết hạn để bảng không phình
      await env.DB.prepare("DELETE FROM login_attempts WHERE locked_until < ?1 AND first_at < ?2").bind(now, now - LOGIN_WINDOW_SEC).run();
      return;
    } catch { /* rơi xuống bộ nhớ */ }
  }
  if (mem.size >= MEM_MAX) mem.clear();
  mem.set(key, next);
}

export async function guardClear(env: GuardEnv, key: string): Promise<void> {
  mem.delete(key);
  if (!env.DB) return;
  try { await env.DB.prepare("DELETE FROM login_attempts WHERE ip_hash = ?").bind(key).run(); } catch { /* bỏ qua */ }
}

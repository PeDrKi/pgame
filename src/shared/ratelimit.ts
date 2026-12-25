// Giới hạn số lần nhập sai mã giảng viên (chống dò mật khẩu). Hàm thuần, dùng cả ở Worker (theo địa chỉ) và trong phòng (theo phòng).
// Thời gian tính bằng GIÂY (epoch).

export const LOGIN_WINDOW_SEC = 15 * 60; // đếm số lần sai trong 15 phút
export const LOGIN_MAX_FAILS = 8; // sai quá số này thì khóa
export const LOGIN_LOCK_SEC = 15 * 60; // thời gian khóa

export interface Attempt { fails: number; firstAt: number; lockedUntil: number }

/** Còn bị khóa không? Trả về số giây phải chờ (0 = được thử). */
export function retryAfter(a: Attempt | null | undefined, now: number): number {
  if (!a || a.lockedUntil <= now) return 0;
  return Math.ceil(a.lockedUntil - now);
}

/** Ghi nhận một lần sai; đủ `max` lần trong cửa sổ thì khóa `lockSec` giây. */
export function recordFail(a: Attempt | null | undefined, now: number, max = LOGIN_MAX_FAILS, windowSec = LOGIN_WINDOW_SEC, lockSec = LOGIN_LOCK_SEC): Attempt {
  // hết khóa hoặc quá cửa sổ thì đếm lại từ đầu
  const fresh = !a || (a.lockedUntil <= now && a.lockedUntil > 0) || now - a.firstAt >= windowSec;
  const base: Attempt = fresh ? { fails: 0, firstAt: now, lockedUntil: 0 } : a!;
  const fails = base.fails + 1;
  return { fails, firstAt: base.firstAt, lockedUntil: fails >= max ? now + lockSec : base.lockedUntil };
}

export const maxFromEnv = (v: unknown): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : LOGIN_MAX_FAILS;
};

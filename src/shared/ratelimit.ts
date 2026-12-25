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

/** Địa chỉ dùng làm khóa đếm. IPv6: chỉ lấy 64 bit đầu, vì một máy tự đổi được phần sau tùy ý. */
export function netOf(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [l, r] = ip.toLowerCase().split("::");
  const left = l ? l.split(":") : [];
  const right = r ? r.split(":") : [];
  const full = r === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return full.slice(0, 4).map((h) => h.replace(/^0+(?=.)/, "")).join(":");
}

export const PIN_MAX = 40; // số PIN KHÁC NHAU không có phòng mà một mạng được thử
export const PIN_WINDOW_MS = 10 * 60_000;

/**
 * Chặn dò PIN, đếm trong bộ nhớ (không tốn lượt ghi). Đếm số PIN khác nhau chứ không đếm số lần: một tab cũ tự nối lại cùng một PIN đã hết hạn rất nhiều lần.
 * PIN đã biết là có phòng luôn được qua, để một người dò trong lớp không khóa được cả lớp dùng chung wifi.
 */
export class PinGuard {
  private tried = new Map<string, { at: number; pins: Set<string> }>();
  private live = new Set<string>();

  /** Gọi TRƯỚC khi tra phòng (tính trước nên gửi dồn cùng lúc cũng không lách được). false = từ chối. */
  take(net: string, pin: string, now: number): boolean {
    if (this.live.has(pin)) return true;
    let t = this.tried.get(net);
    if (!t || now - t.at >= PIN_WINDOW_MS) {
      if (this.tried.size >= 5000) this.tried.clear();
      this.tried.set(net, (t = { at: now, pins: new Set() }));
    }
    if (t.pins.has(pin)) return true;
    if (t.pins.size >= PIN_MAX) return false;
    t.pins.add(pin);
    return true;
  }

  /** Kết quả tra: có phòng thì không tính là lần dò. */
  seen(net: string, pin: string, exists: boolean): void {
    if (!exists) return void this.live.delete(pin);
    if (this.live.size >= 5000) this.live.clear();
    this.live.add(pin);
    this.tried.get(net)?.pins.delete(pin);
  }
}

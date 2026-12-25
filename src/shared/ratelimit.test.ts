import { describe, expect, it } from "vitest";
import { LOGIN_LOCK_SEC, LOGIN_MAX_FAILS, LOGIN_WINDOW_SEC, maxFromEnv, netOf, PIN_MAX, PIN_WINDOW_MS, PinGuard, recordFail, retryAfter, type Attempt } from "./ratelimit";

describe("ratelimit", () => {
  it("chưa sai lần nào thì không bị khóa", () => {
    expect(retryAfter(null, 1000)).toBe(0);
  });
  it("sai đủ số lần thì khóa, và còn bao nhiêu giây phải chờ", () => {
    let a: Attempt | null = null;
    for (let i = 0; i < LOGIN_MAX_FAILS - 1; i++) { a = recordFail(a, 1000 + i); expect(retryAfter(a, 1000 + i)).toBe(0); }
    a = recordFail(a, 1100);
    expect(a.fails).toBe(LOGIN_MAX_FAILS);
    expect(retryAfter(a, 1100)).toBe(LOGIN_LOCK_SEC);
    expect(retryAfter(a, 1100 + 60)).toBe(LOGIN_LOCK_SEC - 60);
    expect(retryAfter(a, 1100 + LOGIN_LOCK_SEC)).toBe(0);
  });
  it("hết khóa thì đếm lại từ đầu", () => {
    let a: Attempt | null = null;
    for (let i = 0; i < LOGIN_MAX_FAILS; i++) a = recordFail(a, 1000);
    const later = 1000 + LOGIN_LOCK_SEC + 1;
    const b = recordFail(a, later);
    expect(b.fails).toBe(1);
    expect(retryAfter(b, later)).toBe(0);
  });
  it("sai rải rác ngoài cửa sổ không cộng dồn", () => {
    let a: Attempt | null = null;
    for (let i = 0; i < LOGIN_MAX_FAILS - 1; i++) a = recordFail(a, 1000);
    a = recordFail(a, 1000 + LOGIN_WINDOW_SEC);
    expect(a.fails).toBe(1);
    expect(retryAfter(a, 1000 + LOGIN_WINDOW_SEC)).toBe(0);
  });
  it("đang khóa mà vẫn sai thì không kéo dài vô hạn", () => {
    let a: Attempt | null = null;
    for (let i = 0; i < LOGIN_MAX_FAILS; i++) a = recordFail(a, 1000);
    const lock = a!.lockedUntil;
    a = recordFail(a, 1010);
    expect(a.lockedUntil).toBeGreaterThanOrEqual(lock);
    expect(a.lockedUntil).toBeLessThanOrEqual(1010 + LOGIN_LOCK_SEC);
  });
  it("ngưỡng đọc từ biến môi trường, giá trị lạ về mặc định", () => {
    expect(maxFromEnv("3")).toBe(3);
    expect(maxFromEnv("abc")).toBe(LOGIN_MAX_FAILS);
    expect(maxFromEnv(undefined)).toBe(LOGIN_MAX_FAILS);
    expect(maxFromEnv("0")).toBe(LOGIN_MAX_FAILS);
  });
});

describe("netOf", () => {
  it("IPv4 giữ nguyên; IPv6 gộp theo 64 bit đầu, viết kiểu nào cũng như nhau", () => {
    expect(netOf("203.0.113.9")).toBe("203.0.113.9");
    expect(netOf("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2");
    expect(netOf("2001:0DB8:0001:0002:ffff:1:2:3")).toBe("2001:db8:1:2");
    expect(netOf("2001:db8::1")).toBe("2001:db8:0:0");
    expect(netOf("::1")).toBe("0:0:0:0");
  });
});

describe("PinGuard", () => {
  const fill = (g: PinGuard) => { for (let i = 0; i < PIN_MAX; i++) expect(g.take("a", `x${i}`, 0)).toBe(true); };
  it("quá số PIN khác nhau thì chặn mạng đó, mạng khác không sao, hết cửa sổ thì mở lại", () => {
    const g = new PinGuard();
    fill(g);
    expect(g.take("a", "lạ", 1)).toBe(false);
    expect(g.take("b", "lạ", 1)).toBe(true);
    expect(g.take("a", "lạ", PIN_WINDOW_MS)).toBe(true);
  });
  it("tab cũ nối lại mãi một PIN hết hạn không bị tính nhiều lần", () => {
    const g = new PinGuard();
    for (let i = 0; i < 500; i++) { expect(g.take("a", "cũ", i)).toBe(true); g.seen("a", "cũ", false); }
    expect(g.take("a", "mới", 501)).toBe(true);
  });
  it("PIN có phòng vẫn vào được dù mạng đang bị chặn; phòng mất rồi thì thôi", () => {
    const g = new PinGuard();
    g.seen("b", "thật", true);
    fill(g);
    expect(g.take("a", "thật", 1)).toBe(true);
    g.seen("a", "thật", false);
    expect(g.take("a", "thật", 1)).toBe(false);
  });
});

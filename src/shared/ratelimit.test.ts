import { describe, expect, it } from "vitest";
import { LOGIN_LOCK_SEC, LOGIN_MAX_FAILS, LOGIN_WINDOW_SEC, maxFromEnv, recordFail, retryAfter, type Attempt } from "./ratelimit";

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

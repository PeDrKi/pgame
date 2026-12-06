import { describe, expect, it } from "vitest";
import { DAILY_ROWS_LIMIT, estimateRows, levelOf, nextReset, pctOf, sessionsLeft, utcDayStart } from "./usage";

describe("estimateRows", () => {
  it("không thấp hơn số đo thực và không quá 2 lần (cố ý hơi cao để cảnh báo sớm)", () => {
    const live = estimateRows("live", 70, 3); // đo được 292
    const self = estimateRows("self", 70, 6); // đo được 1054
    expect(live).toBeGreaterThanOrEqual(292);
    expect(live).toBeLessThanOrEqual(292 * 2);
    expect(self).toBeGreaterThanOrEqual(1054);
    expect(self).toBeLessThanOrEqual(1054 * 2);
  });
  it("tăng theo số người và số câu; tự làm bài tốn hơn cả lớp", () => {
    expect(estimateRows("live", 70, 20)).toBeGreaterThan(estimateRows("live", 70, 10));
    expect(estimateRows("live", 71, 10)).toBeGreaterThan(estimateRows("live", 70, 10));
    expect(estimateRows("self", 70, 10)).toBeGreaterThan(estimateRows("live", 70, 10));
  });
  it("trường hợp biên", () => {
    expect(estimateRows("live", 0, 10)).toBe(0);
    expect(estimateRows("live", 5, 0)).toBeGreaterThan(0);
    expect(estimateRows("live", -3, 4)).toBe(0);
    expect(estimateRows("live", 2.9, 2.9)).toBe(estimateRows("live", 2, 2));
  });
  it("một lớp 70 người 20 câu chiếm vài phần trăm hạn mức ngày", () => {
    const pct = pctOf(estimateRows("live", 70, 20));
    expect(pct).toBeGreaterThan(1);
    expect(pct).toBeLessThan(10);
  });
});

describe("mức cảnh báo và mốc ngày", () => {
  it("levelOf", () => {
    expect(levelOf(0)).toBe("ok");
    expect(levelOf(59.9)).toBe("ok");
    expect(levelOf(60)).toBe("warn");
    expect(levelOf(89.9)).toBe("warn");
    expect(levelOf(90)).toBe("danger");
    expect(levelOf(250)).toBe("danger");
  });
  it("ngày UTC đặt lại lúc 00:00 UTC (07:00 giờ Việt Nam)", () => {
    const t = Date.UTC(2026, 11, 5, 23, 59, 59);
    expect(utcDayStart(t)).toBe(Date.UTC(2026, 11, 5));
    expect(nextReset(t)).toBe(Date.UTC(2026, 11, 6));
    expect(new Date(nextReset(t) + 7 * 3600_000).getUTCHours()).toBe(7); // giờ Việt Nam
  });
  it("sessionsLeft", () => {
    expect(sessionsLeft(0, 2000)).toBe(50);
    expect(sessionsLeft(DAILY_ROWS_LIMIT + 5, 2000)).toBe(0);
    expect(sessionsLeft(0, 0)).toBe(Infinity);
  });
});

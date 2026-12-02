import { describe, expect, it } from "vitest";
import { computeScore, creditedElapsed, isWithinDeadline, judge, MAX_COMPENSATION_MS } from "./scoring";

const base = {
  basePoints: 100,
  timeLimitMs: 20_000 as number | null,
  timeBonus: true,
  streakBonus: true,
};

describe("computeScore: điểm cơ bản + thưởng thời gian + thưởng chuỗi", () => {
  it("ví dụ: đúng sau 5 giây/20 giây, chuỗi đúng thứ 3 => 100 + 37.5 (làm tròn 38) + 20", () => {
    const r = computeScore({ ...base, isCorrect: true, elapsedMs: 5000, streakBefore: 2 });
    expect(r).toEqual({ points: 158, base: 100, timeBonus: 38, streakBonus: 20, streakAfter: 3, accepted: true });
  });

  it("trả lời ngay tức thì: thưởng thời gian tối đa (50% điểm cơ bản)", () => {
    const r = computeScore({ ...base, isCorrect: true, elapsedMs: 0, streakBefore: 0 });
    expect(r).toMatchObject({ base: 100, timeBonus: 50, streakBonus: 0, points: 150 });
  });

  it("sát giờ: chỉ còn điểm cơ bản", () => {
    const r = computeScore({ ...base, isCorrect: true, elapsedMs: 20_000, streakBefore: 0 });
    expect(r).toMatchObject({ points: 100, timeBonus: 0 });
  });

  it("trong ân hạn 500 ms: được nhận, thưởng thời gian chặn ở 0 (không âm)", () => {
    const r = computeScore({ ...base, isCorrect: true, elapsedMs: 20_400, streakBefore: 0 });
    expect(r.accepted).toBe(true);
    expect(r.timeBonus).toBe(0);
    expect(r.points).toBe(100);
  });

  it("quá hạn + ân hạn: không nhận, chuỗi về 0", () => {
    const r = computeScore({ ...base, isCorrect: true, elapsedMs: 20_501, streakBefore: 4 });
    expect(r).toMatchObject({ points: 0, streakAfter: 0, accepted: false });
  });

  it("sai: 0 điểm, chuỗi về 0", () => {
    const r = computeScore({ ...base, isCorrect: false, elapsedMs: 1000, streakBefore: 4 });
    expect(r).toMatchObject({ points: 0, streakAfter: 0, accepted: true });
  });

  it("thưởng chuỗi: câu đúng đầu tiên không có, tăng 10 mỗi câu, tối đa +50", () => {
    const at = (streakBefore: number) =>
      computeScore({ ...base, timeBonus: false, isCorrect: true, elapsedMs: 0, streakBefore }).streakBonus;
    expect(at(0)).toBe(0);
    expect(at(1)).toBe(10);
    expect(at(5)).toBe(50);
    expect(at(20)).toBe(50);
  });

  it("tắt thưởng thời gian và thưởng chuỗi: chỉ còn điểm cơ bản", () => {
    const r = computeScore({ ...base, timeBonus: false, streakBonus: false, isCorrect: true, elapsedMs: 1000, streakBefore: 9 });
    expect(r).toMatchObject({ points: 100, timeBonus: 0, streakBonus: 0 });
  });

  it("không giới hạn thời gian: luôn nhận, không có thưởng thời gian, vẫn có thưởng chuỗi", () => {
    const r = computeScore({ ...base, timeLimitMs: null, isCorrect: true, elapsedMs: 600_000, streakBefore: 2 });
    expect(r).toMatchObject({ accepted: true, timeBonus: 0, streakBonus: 20, points: 120 });
  });

  it("điểm cơ bản khác nhau theo câu", () => {
    const r = computeScore({ ...base, basePoints: 200, isCorrect: true, elapsedMs: 10_000, streakBefore: 0 });
    expect(r).toMatchObject({ base: 200, timeBonus: 50, points: 250 });
  });

  it("elapsed âm bị từ chối", () => {
    expect(isWithinDeadline(-1, 20_000)).toBe(false);
    expect(isWithinDeadline(-1, null)).toBe(false);
  });
});

describe("judge", () => {
  it("một đáp án đúng/sai", () => {
    expect(judge(["b"], ["b"])).toBe(true);
    expect(judge(["a"], ["b"])).toBe(false);
  });
  it("nhiều đáp án: tất cả hoặc không, không phụ thuộc thứ tự", () => {
    expect(judge(["c", "a"], ["a", "c"])).toBe(true);
    expect(judge(["a"], ["a", "c"])).toBe(false);
    expect(judge(["a", "b", "c"], ["a", "c"])).toBe(false);
  });
});

describe("creditedElapsed: bù độ trễ mạng có giới hạn", () => {
  it("không có số của máy học sinh (hoặc không hợp lệ): dùng số của server", () => {
    expect(creditedElapsed(6000)).toBe(6000);
    expect(creditedElapsed(6000, undefined)).toBe(6000);
    expect(creditedElapsed(6000, -5)).toBe(6000);
    expect(creditedElapsed(6000, Number.NaN)).toBe(6000);
    expect(creditedElapsed(6000, "1000")).toBe(6000);
  });
  it("mạng chậm trong mức cho phép: lấy đúng số của máy học sinh", () => {
    expect(creditedElapsed(6200, 5000)).toBe(5000); // lệch 1,2 giây
    expect(creditedElapsed(6500, 5000)).toBe(5000); // lệch đúng 1,5 giây
  });
  it("lệch quá mức bù tối đa: chỉ bù tối đa 1,5 giây (không thể khai nhỏ để chiếm lợi thế)", () => {
    expect(creditedElapsed(8000, 3000)).toBe(8000 - MAX_COMPENSATION_MS);
    expect(creditedElapsed(8000, 0)).toBe(8000 - MAX_COMPENSATION_MS);
  });
  it("máy học sinh khai lớn hơn server: không bao giờ vượt số của server", () => {
    expect(creditedElapsed(8000, 9000)).toBe(8000);
  });
  it("đáp án đến muộn sau ngưỡng bù vẫn bị từ chối", () => {
    // 20 giây + 500 ms ân hạn: server đo 23 giây, máy học sinh khai 5 giây => chỉ bù 1,5 giây => 21,5 giây => quá hạn
    expect(isWithinDeadline(creditedElapsed(23_000, 5000), 20_000)).toBe(false);
    // server đo 21,8 giây, máy học sinh đo 20,2 giây (mạng chậm 1,6 giây) => 20,3 giây => được nhận
    expect(isWithinDeadline(creditedElapsed(21_800, 20_200), 20_000)).toBe(true);
  });
});

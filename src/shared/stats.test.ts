import { describe, expect, it } from "vitest";
import { aggregateDeck, sessionStat } from "./stats";

const rows = (...a: ({ c: number; ms: number } | null)[][]) => a.map((answers, i) => ({ score: 100 * (i + 1), answers }));

describe("sessionStat", () => {
  it("đếm đúng, đã trả lời, thời gian; câu không trả lời tính vào mẫu số", () => {
    const s = sessionStat({ id: "s1", finishedAt: 10, played: 2 }, ["Q1", "Q2", "Q3"], rows(
      [{ c: 1, ms: 2000 }, null, null],
      [{ c: 0, ms: 4000 }, { c: 1, ms: 1000 }, null],
    ));
    expect(s.players).toBe(2);
    expect(s.questions).toHaveLength(2); // câu 3 chưa chơi
    expect(s.questions[0]).toMatchObject({ players: 2, answered: 2, correct: 1, ms: 6000 });
    expect(s.questions[1]).toMatchObject({ players: 2, answered: 1, correct: 1 });
    expect(s.avgScore).toBe(150);
  });
  it("không có người chơi hoặc dữ liệu hỏng thì không lỗi", () => {
    const s = sessionStat({ id: "s", finishedAt: 1, played: 5 }, ["A"], []);
    expect(s.players).toBe(0);
    expect(s.questions[0].players).toBe(0);
    expect(sessionStat({ id: "s", finishedAt: 1, played: 1 }, ["A"], [{ score: NaN, answers: undefined as never }]).avgScore).toBe(0);
  });
});

describe("aggregateDeck", () => {
  const s1 = sessionStat({ id: "a", finishedAt: 100, played: 2 }, ["Hà Nội?", "2+2?"], rows([{ c: 1, ms: 1000 }, { c: 0, ms: 3000 }], [{ c: 0, ms: 2000 }, { c: 0, ms: 3000 }]));
  const s2 = sessionStat({ id: "b", finishedAt: 200, played: 2 }, ["ha noi?", "2+2?"], rows([{ c: 1, ms: 1000 }, { c: 1, ms: 1000 }], [{ c: 1, ms: 1000 }, null]));
  it("gộp theo nội dung đề bài (bỏ dấu, hoa thường) và xếp câu khó nhất trước", () => {
    const d = aggregateDeck([s2, s1]); // thứ tự vào không quan trọng
    expect(d.sessions).toBe(2);
    expect(d.players).toBe(4);
    expect(d.questions).toHaveLength(2);
    expect(d.questions[0].prompt).toBe("2+2?"); // 1/4 = 25%
    expect(d.questions[0].pct).toBe(25);
    expect(d.questions[1].pct).toBe(75); // Hà Nội: 3/4
    expect(d.questions[1].sessions).toBe(2);
    expect(d.avgPct).toBe(50); // 4 đúng / 8
    expect(d.lastAt).toBe(200);
    expect(d.trend.map((t) => t.id)).toEqual(["a", "b"]);
    expect(d.trend[0].pct).toBe(25);
    expect(d.trend[1].pct).toBe(75);
  });
  it("chưa có buổi nào", () => {
    const d = aggregateDeck([]);
    expect(d).toMatchObject({ sessions: 0, players: 0, avgPct: null, avgScore: null, lastAt: null, trend: [], questions: [] });
  });
  it("buổi không có người chơi không làm hỏng phép chia", () => {
    const e = sessionStat({ id: "e", finishedAt: 5, played: 1 }, ["X"], []);
    const d = aggregateDeck([e]);
    expect(d.avgPct).toBeNull();
    expect(d.trend[0].pct).toBeNull();
    expect(d.questions).toEqual([]);
  });
});

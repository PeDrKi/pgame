import { describe, expect, it } from "vitest";
import { summarizeStudents } from "./summary";

const S = [
  { id: "s3", title: "Buổi 3", finishedAt: 3000, playedCount: 10 },
  { id: "s2", title: "Buổi 2", finishedAt: 2000, playedCount: 10 },
  { id: "s1", title: "Buổi 1", finishedAt: 1000, playedCount: 5 },
];
describe("summarizeStudents", () => {
  it("gộp theo MSSV (không phân biệt hoa thường), tính tổng/TB/vắng/tỉ lệ đúng", () => {
    const rows = summarizeStudents(S, [
      { sessionId: "s1", sid: "21001", name: "An Cũ", score: 100, correct: 5 },
      { sessionId: "s2", sid: "21001", name: "Nguyễn Văn An", score: 300, correct: 7 },
      { sessionId: "s3", sid: "21001", name: "Nguyễn Văn An", score: 200, correct: 3 },
      { sessionId: "s2", sid: "dh02", name: "Trần Thị Bình", score: 500, correct: 9 },
    ]);
    expect(rows.map((r) => r.sid)).toEqual(["21001", "DH02"]);
    const an = rows.find((r) => r.sid === "21001")!;
    expect(an).toMatchObject({ name: "Nguyễn Văn An", attended: 3, missed: 0, total: 600, avg: 200, last: 3000 });
    expect(an.scores).toEqual({ s1: 100, s2: 300, s3: 200 });
    expect(an.pctCorrect).toBe(60); // 15/25
    const binh = rows.find((r) => r.sid === "DH02")!;
    expect(binh).toMatchObject({ attended: 1, missed: 2, total: 500, avg: 500, pctCorrect: 90 });
  });
  it("sắp theo tổng điểm giảm dần; bằng điểm thì theo tên", () => {
    const rows = summarizeStudents(S, [
      { sessionId: "s1", sid: "B", name: "Bình", score: 100, correct: 1 },
      { sessionId: "s1", sid: "A", name: "An", score: 100, correct: 1 },
      { sessionId: "s1", sid: "C", name: "Cường", score: 300, correct: 1 },
    ]);
    expect(rows.map((r) => r.sid)).toEqual(["C", "A", "B"]);
  });
  it("bỏ qua dòng không có MSSV hoặc thuộc buổi không xét; cùng buổi nhiều dòng lấy điểm cao nhất, không đếm hai lần", () => {
    const rows = summarizeStudents(S, [
      { sessionId: "s1", sid: "", name: "Ẩn danh 1", score: 999, correct: 1 },
      { sessionId: "zzz", sid: "A", name: "An", score: 999, correct: 1 },
      { sessionId: "s1", sid: "A", name: "An", score: 100, correct: 2 },
      { sessionId: "s1", sid: "a", name: "An", score: 150, correct: 3 },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ attended: 1, total: 150, missed: 2 });
  });
  it("không có dữ liệu thì trả về mảng rỗng", () => {
    expect(summarizeStudents([], [])).toEqual([]);
  });
});

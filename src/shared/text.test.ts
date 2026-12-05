import { describe, expect, it } from "vitest";
import { cleanTags, fold, quizSearchText } from "./text";

describe("fold", () => {
  it("bỏ dấu và chữ hoa", () => {
    expect(fold("  Hành   TINH Đỏ ")).toBe("hanh tinh do");
    expect(fold("đường")).toBe("duong");
  });
});
describe("cleanTags", () => {
  it("làm sạch, bỏ trùng, cắt độ dài và số lượng", () => {
    expect(cleanTags([" #Chương 3 ", "chuong 3", "", "Khó", 5, "x".repeat(50)])).toEqual(["Chương 3", "Khó", "x".repeat(24)]);
    expect(cleanTags(Array.from({ length: 20 }, (_, i) => "t" + i))).toHaveLength(8);
    expect(cleanTags("không phải mảng")).toBeNull();
  });
});
describe("quizSearchText", () => {
  it("gồm tên, thẻ, câu hỏi, đáp án và giải thích", () => {
    const t = quizSearchText("Ôn tập", "Toán", ["Chương 3"], [{ type: "single", prompt: "Hành tinh nào lớn nhất?", options: [{ id: "a", text: "Sao Mộc" }, { id: "b", text: "Sao Thổ" }], correct: ["a"], timeLimitSec: null, points: 100, explanation: "Vì khối lượng" }]);
    for (const w of ["on tap", "toan", "chuong 3", "hanh tinh", "sao moc", "khoi luong"]) expect(t).toContain(w);
  });
});

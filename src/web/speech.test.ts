import { describe, expect, it } from "vitest";
import { plain, questionIntro } from "./speech";

describe("plain (đọc công thức toán thành lời)", () => {
  it("giữ nguyên văn bản thường, gộp khoảng trắng", () => {
    expect(plain("  Thủ  đô\nlà gì? ")).toBe("Thủ đô là gì?");
  });
  it("phân số, căn, mũ", () => {
    expect(plain("Tính $\\frac{5}{6}$")).toBe("Tính 5 phần 6");
    expect(plain("$\\sqrt{x+1}$")).toBe("căn x cộng 1");
    expect(plain("$x^2 + y^{3}$")).toBe("x bình phương cộng y lập phương");
    expect(plain("$2^{10}$")).toBe("2 mũ 10");
  });
  it("ký hiệu và lệnh lạ không để lại dấu \\ hoặc $", () => {
    const t = plain("$a \\le b \\cdot \\pi \\foo{c}$");
    expect(t).not.toMatch(/[\\$]/);
    expect(t).toContain("nhỏ hơn hoặc bằng");
    expect(t).toContain("nhân");
    expect(t).toContain("pi");
  });
  it("phân số lồng nhau", () => {
    expect(plain("$\\frac{\\frac{1}{2}}{3}$")).not.toMatch(/[\\${}]/);
  });
});

describe("questionIntro", () => {
  const q: any = { pos: 2, total: 10, prompt: "Giá trị $\\frac{1}{2}$ là?", qtype: "multi", timeLimitSec: 20, options: [{ id: "a", text: "0,5" }, { id: "b", text: "$x^2$" }] };
  it("có số câu, thời gian, đề và phương án", () => {
    const t = questionIntro(q);
    expect(t).toContain("Câu 3 trên 10.");
    expect(t).toContain("Chọn tất cả đáp án đúng.");
    expect(t).toContain("Thời gian 20 giây.");
    expect(t).toContain("1 phần 2");
    expect(t).toContain("Phương án A: 0,5.");
    expect(t).toContain("Phương án B: x bình phương.");
  });
  it("không giới hạn thời gian", () => {
    expect(questionIntro({ ...q, timeLimitSec: null, qtype: "single" })).toContain("Không giới hạn thời gian.");
  });
});

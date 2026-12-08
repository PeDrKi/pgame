import { describe, expect, it } from "vitest";
import { parseWordText } from "./wordParse";

const one = (t: string) => { const r = parseWordText(t); expect(r.questions).toHaveLength(1); return r.questions[0]; };

describe("parseWordText", () => {
  it("đề chuẩn: Câu N., A-D, Đáp án, Giải thích", () => {
    const r = parseWordText(`Câu 1. Thủ đô của Việt Nam là gì?
A. Hà Nội
B. Huế
C. Đà Nẵng
D. Cần Thơ
Đáp án: A
Giải thích: Hà Nội là thủ đô từ năm 1010.

Câu 2: 2 + 2 = ?
A) 3
B) 4
Đáp án: B`);
    expect(r.questions).toHaveLength(2);
    expect(r.questions[0]).toMatchObject({ prompt: "Thủ đô của Việt Nam là gì?", options: ["Hà Nội", "Huế", "Đà Nẵng", "Cần Thơ"], correct: [0], explanation: "Hà Nội là thủ đô từ năm 1010." });
    expect(r.questions[1]).toMatchObject({ prompt: "2 + 2 = ?", options: ["3", "4"], correct: [1] });
    expect(r.warnings).toEqual([]);
  });

  it("nhiều đáp án đúng: A, C / A và C / A|C", () => {
    for (const ans of ["A, C", "A và C", "A|C", "a c", "A;C"]) {
      expect(one(`Câu 1. Chọn số lẻ\nA. 1\nB. 2\nC. 3\nD. 4\nĐáp án: ${ans}`).correct).toEqual([0, 2]);
    }
  });

  it("đáp án kèm nội dung: 'Đáp án: B. Huế'", () => {
    expect(one("Câu 1. X?\nA. a\nB. Huế\nĐáp án: B. Huế").correct).toEqual([1]);
  });

  it("đánh dấu đúng ngay trên phương án: * ✓ (đúng)", () => {
    expect(one("Câu 1. X?\nA. a\n*B. b\nC. c").correct).toEqual([1]);
    expect(one("Câu 1. X?\nA. a ✓\nB. b\nC. c").correct).toEqual([0]);
    const q = one("Câu 1. X?\nA. a\nB. b (đúng)\nC. c (Đúng)");
    expect(q.correct).toEqual([1, 2]);
    expect(q.options).toEqual(["a", "b", "c"]);
  });

  it("nhiều phương án trên một dòng", () => {
    const q = one("Câu 1. 1+1?\nA. 1    B. 2    C. 3    D. 4\nĐáp án: B");
    expect(q.options).toEqual(["1", "2", "3", "4"]);
    expect(q.correct).toEqual([1]);
  });

  it("đề bài nhiều dòng, phương án nhiều dòng, công thức giữ nguyên", () => {
    const q = one("Câu 3. Cho hàm số $f(x)=x^2$.\nTính $f(3)$.\nA. $6$\nB. $9$\nvà tiếp theo dòng sau\nC. 12\nĐáp án: B");
    expect(q.prompt).toBe("Cho hàm số $f(x)=x^2$.\nTính $f(3)$.");
    expect(q.options[1]).toBe("$9$ và tiếp theo dòng sau");
  });

  it("chữ A. trong đề bài không bị nhầm là phương án", () => {
    const q = one("Câu 1. Chọn câu đúng về A.I. hiện nay\nA. Rất mạnh\nB. Yếu\nĐáp án: A");
    expect(q.prompt).toBe("Chọn câu đúng về A.I. hiện nay");
    expect(q.options).toEqual(["Rất mạnh", "Yếu"]);
  });

  it("kiểu đánh số trần 1. 2. 3. và gạch đầu dòng, khoảng trắng lạ từ Word", () => {
    const r = parseWordText("1. Hỏi một?\n- A. x\n- B. y\nĐáp án: A\n2. Hỏi hai?\n A. p\nB. q\nĐáp án: B");
    expect(r.questions.map((q) => q.options)).toEqual([["x", "y"], ["p", "q"]]);
    expect(r.questions.map((q) => q.correct)).toEqual([[0], [1]]);
  });

  it("không đánh số: các câu cách nhau bằng dòng trống", () => {
    const r = parseWordText("Thủ đô là gì?\nA. Hà Nội\nB. Huế\nĐáp án: A\n\nMặt trời mọc hướng nào?\nA. Đông\nB. Tây\nĐáp án: A");
    expect(r.questions.map((q) => q.prompt)).toEqual(["Thủ đô là gì?", "Mặt trời mọc hướng nào?"]);
  });

  it("bỏ phần tiêu đề trước câu 1 và báo lại", () => {
    const r = parseWordText("ĐỀ KIỂM TRA GIỮA KỲ\nThời gian 45 phút\n\nCâu 1. X?\nA. a\nB. b\nĐáp án: A");
    expect(r.questions).toHaveLength(1);
    expect(r.warnings.join()).toMatch(/Bỏ qua 2 dòng/);
  });

  it("thiếu đáp án hoặc quá 4 phương án thì giữ câu và ghi chú", () => {
    const a = one("Câu 1. X?\nA. a\nB. b");
    expect(a.correct).toEqual([]);
    expect(a.notes.join()).toMatch(/chưa thấy đáp án/);
    const b = one("Câu 1. X?\nA. a\nB. b\nC. c\nD. d\nE. e\nĐáp án: E");
    expect(b.options).toHaveLength(5);
    expect(b.notes.join()).toMatch(/5 phương án/);
    expect(b.notes.join()).toMatch(/ngoài A-D/);
  });

  it("văn bản không có câu hỏi nào", () => {
    expect(parseWordText("   \n\n").questions).toEqual([]);
    expect(parseWordText("chỉ là một đoạn văn không có phương án").questions).toEqual([]);
  });

  it("200 câu chạy nhanh", () => {
    const big = Array.from({ length: 200 }, (_, i) => `Câu ${i + 1}. Hỏi ${i}?\nA. a\nB. b\nC. c\nD. d\nĐáp án: ${"ABCD"[i % 4]}`).join("\n\n");
    const t0 = Date.now();
    const r = parseWordText(big);
    expect(r.questions).toHaveLength(200);
    expect(Date.now() - t0).toBeLessThan(500);
  });
});

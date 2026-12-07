import { describe, expect, it } from "vitest";
import { blankDraft, draftIssue, draftsToText, isBlankDraft, textToDrafts, toggleCorrect, withType } from "./formModel";
import { importQuiz, SAMPLE_CSV, SAMPLE_MATH_CSV } from "./quizImport";

/** Văn bản → bản nháp → văn bản phải cho đúng các câu hỏi như đọc thẳng văn bản gốc. */
const roundtrip = (text: string) => {
  const { drafts, error } = textToDrafts(text);
  expect(error).toBeNull();
  return { drafts, text2: draftsToText(drafts) };
};

describe("khứ hồi văn bản ↔ biểu mẫu", () => {
  it("đề mẫu và đề mẫu có công thức", () => {
    for (const src of [SAMPLE_CSV, SAMPLE_MATH_CSV]) {
      const { text2 } = roundtrip(src);
      const a = importQuiz(src), b = importQuiz(text2);
      expect(b.errors).toEqual([]);
      expect(b.questions).toEqual(a.questions);
    }
  });

  it("dán từ Excel (tab), tiêu đề tiếng Việt, câu nhiều đáp án, không giới hạn, giải thích có dấu phẩy, xuống dòng và ngoặc kép", () => {
    const src = [
      "Đề bài\tA\tB\tC\tD\tĐáp án đúng\tThời gian\tĐiểm\tGiải thích\tLoại",
      "Số nguyên tố?\t2\t4\t3\t9\ta|c\tkhông giới hạn\t150\t\"Vì 2 và 3 chỉ chia hết cho 1 và chính nó, \"\"đúng\"\"\nxuống dòng\"\tmulti",
      "1+1=?\t2\t3\t\t\ta\t30 giây\t\t\t",
    ].join("\n");
    const { text2 } = roundtrip(src);
    const a = importQuiz(src), b = importQuiz(text2);
    expect(a.errors).toEqual([]);
    expect(b.errors).toEqual([]);
    expect(b.questions).toEqual(a.questions);
    expect(b.questions[0].timeLimitSec).toBeNull();
    expect(b.questions[0].explanation).toContain("\n");
  });

  it("JSON cũng đọc được vào biểu mẫu", () => {
    const src = JSON.stringify([{ type: "single", prompt: "Q?", options: [{ id: "a", text: "x" }, { id: "b", text: "y" }], correct: ["b"], timeLimitSec: null, points: 50 }]);
    const { text2 } = roundtrip(src);
    expect(importQuiz(text2).questions).toEqual(importQuiz(src).questions);
  });

  it("giữ nguyên câu đang sai thay vì bỏ đi", () => {
    const src = "type,prompt,a,b,c,d,correct,time,points,explanation\nsingle,Câu lỗi,Chỉ một,,,,a,5,100,\nsingle,Câu tốt,A,B,,,b,20,100,\n";
    const { drafts, text2 } = roundtrip(src);
    expect(drafts).toHaveLength(2);
    expect(draftIssue(drafts[0])).toMatch(/2 đến 4 phương án/);
    expect(draftIssue(drafts[1])).toBeNull();
    const r = importQuiz(text2);
    expect(r.questions).toHaveLength(1);
    expect(r.errors).toHaveLength(1);
  });

  it("thiếu dòng tiêu đề thì báo lỗi, không đoán mò", () => {
    const { error } = textToDrafts("chỉ là một dòng chữ\nvà dòng nữa");
    expect(error).toMatch(/tiêu đề cột/);
    expect(textToDrafts("[1, 2").error).toMatch(/JSON/);
  });

  it("văn bản trống: không có câu nào", () => {
    expect(textToDrafts("").drafts).toEqual([]);
    expect(draftsToText([])).toBe("");
  });
});

describe("bản nháp", () => {
  it("câu trống hoàn toàn không ghi ra văn bản", () => {
    const d = blankDraft();
    expect(isBlankDraft(d)).toBe(true);
    expect(draftsToText([d, d])).toBe("");
    const filled = { ...blankDraft(), prompt: "Hỏi gì?", options: ["x", "y", "", ""] as [string, string, string, string], correct: [1] };
    const t = draftsToText([d, filled, d]);
    expect(importQuiz(t).questions).toHaveLength(1);
  });

  it("kiểm tra từng câu bằng đúng bộ kiểm tra khi nhập file", () => {
    const base = { ...blankDraft(), prompt: "Hỏi?", options: ["x", "y", "", ""] as [string, string, string, string], correct: [0] };
    expect(draftIssue(base)).toBeNull();
    expect(draftIssue({ ...base, prompt: "" })).toMatch(/thiếu đề bài/);
    expect(draftIssue({ ...base, correct: [] })).toMatch(/thiếu đáp án đúng/);
    expect(draftIssue({ ...base, correct: [2] })).toMatch(/không khớp/);
    expect(draftIssue({ ...base, time: "5" })).toMatch(/tối thiểu/);
    expect(draftIssue({ ...base, time: "none" })).toBeNull();
    expect(draftIssue({ ...base, points: "500" })).toMatch(/từ 0 đến 200/);
    expect(draftIssue({ ...base, options: ["x", "", "", ""] })).toMatch(/2 đến 4/);
  });

  it("chọn đáp án đúng: một đáp án thì thay, nhiều đáp án thì bật/tắt; đổi về một đáp án giữ cái đầu", () => {
    let d = blankDraft();
    d = toggleCorrect(d, 2); d = toggleCorrect(d, 1);
    expect(d.correct).toEqual([1]);
    d = withType(d, "multi"); d = toggleCorrect(d, 3); d = toggleCorrect(d, 0);
    expect(d.correct).toEqual([0, 1, 3]);
    d = toggleCorrect(d, 1);
    expect(d.correct).toEqual([0, 3]);
    expect(withType(d, "single").correct).toEqual([0]);
  });
});

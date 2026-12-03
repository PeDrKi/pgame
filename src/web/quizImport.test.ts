import { describe, expect, it } from "vitest";
import { detectDelimiter, importQuiz, SAMPLE_CSV } from "./quizImport";

const H = "type,prompt,a,b,c,d,correct,time,points,explanation";

describe("importQuiz: nhập cả đề", () => {
  it("file mẫu đọc được đủ 5 câu, không lỗi", () => {
    const r = importQuiz(SAMPLE_CSV);
    expect(r.errors).toEqual([]);
    expect(r.questions).toHaveLength(5);
    expect(r.questions[1].options).toHaveLength(2);
    expect(r.questions[2].timeLimitSec).toBeNull();
    expect(r.questions[3]).toMatchObject({ type: "multi", correct: ["a", "c"] });
    expect(r.questions[4].points).toBe(150);
  });

  it("tự nhận dấu chấm phẩy (Excel tiếng Việt) và có BOM", () => {
    const csv = "\uFEFFtype;prompt;a;b;c;d;correct;time;points;explanation\nsingle;1+1=?;1;2;3;;b;15;100;";
    expect(detectDelimiter(csv.replace(/^\uFEFF/, ""))).toBe(";");
    const r = importQuiz(csv);
    expect(r.errors).toEqual([]);
    expect(r.questions[0]).toMatchObject({ prompt: "1+1=?", correct: ["b"], timeLimitSec: 15 });
  });

  it("dán từ Excel/Google Sheets (tab)", () => {
    const tsv = "prompt\ta\tb\tcorrect\nThủ đô Pháp?\tParis\tLondon\ta";
    const r = importQuiz(tsv);
    expect(r.errors).toEqual([]);
    expect(r.questions[0].options.map((o) => o.text)).toEqual(["Paris", "London"]);
  });

  it("ô có dấu phẩy và xuống dòng trong ngoặc kép", () => {
    const r = importQuiz(`${H}\nsingle,"Xin chào, thế giới",a1,b1,,,a,,,`);
    expect(r.errors).toEqual([]);
    expect(r.questions[0].prompt).toBe("Xin chào, thế giới");
    expect(r.questions[0].timeLimitSec).toBe(20); // mặc định
    expect(r.questions[0].points).toBe(100);
  });

  it("tiêu đề cột tiếng Việt", () => {
    const r = importQuiz("Đề bài,A,B,Đáp án đúng,Thời gian,Điểm\nHai cộng hai?,3,4,b,30 giây,120");
    expect(r.errors).toEqual([]);
    expect(r.questions[0]).toMatchObject({ correct: ["b"], timeLimitSec: 30, points: 120 });
  });

  it("đáp án đúng viết hoa, nhiều đáp án cách nhau |, dấu phẩy hoặc dấu cách", () => {
    for (const c of ["A|C", "a,c", "A C"]) {
      const r = importQuiz(`${H}\nmulti,Q,x,y,z,,"${c}",,,`);
      expect(r.errors).toEqual([]);
      expect(r.questions[0].correct).toEqual(["a", "c"]);
    }
  });

  it("báo MỌI lỗi một lượt, kèm số dòng, và vẫn trả các câu hợp lệ", () => {
    const csv = [
      H,
      "single,Câu tốt,a,b,,,a,15,100,",
      "single,Chỉ một phương án,a,,,,a,15,100,",
      "single,Thời gian quá ngắn,a,b,,,a,5,100,",
      "single,Đáp án ngoài,a,b,,,z,15,100,",
      "single,Hai đáp án đúng,a,b,,,a|b,15,100,",
      "single,Điểm quá lớn,a,b,,,a,15,999,",
      "multi,Câu tốt khác,a,b,c,,a|b,không giới hạn,100,",
    ].join("\n");
    const r = importQuiz(csv);
    expect(r.questions).toHaveLength(2);
    expect(r.errors).toHaveLength(5);
    expect(r.errors[0]).toMatch(/^Dòng 3: .*2 đến 4 phương án/);
    expect(r.errors[1]).toMatch(/^Dòng 4: .*tối thiểu là 10/);
    expect(r.errors[2]).toMatch(/^Dòng 5: .*không khớp/);
    expect(r.errors[3]).toMatch(/^Dòng 6: .*chỉ có đúng một đáp án/);
    expect(r.errors[4]).toMatch(/^Dòng 7: .*0 đến 200/);
    expect(r.total).toBe(7);
  });

  it("số dòng báo lỗi khớp số dòng thật trong file, kể cả khi có dòng trống ở giữa hoặc đầu file", () => {
    const csv = ["", H, "single,Tốt,a,b,,,a,15,100,", ",,,,,,,,,", "single,Ngắn,a,b,,,a,5,100,", ""].join("\n");
    const r = importQuiz(csv);
    expect(r.questions).toHaveLength(1);
    expect(r.total).toBe(2); // dòng trống không tính là câu
    expect(r.errors).toEqual(["Dòng 5: thời gian tối thiểu là 10 giây (đang là 5)"]);
  });

  it("thiếu cột bắt buộc: nói rõ thiếu cột nào", () => {
    const r = importQuiz("prompt,a,b\nx,1,2");
    expect(r.errors[0]).toMatch(/thiếu cột: correct/);
  });

  it("nhiều hơn 4 cột phương án trong dữ liệu không được nhận (chỉ a-d)", () => {
    const r = importQuiz(`${H},e\nsingle,Q,1,2,3,4,a,15,100,,5`);
    expect(r.errors).toEqual([]);
    expect(r.questions[0].options).toHaveLength(4);
  });

  it("đủ 200 câu thì nhận, quá 200 câu bị báo", () => {
    const mk = (n: number) => [H, ...Array.from({ length: n }, (_, i) => `single,Q${i},a,b,,,a,15,100,`)].join("\n");
    expect(importQuiz(mk(200))).toMatchObject({ errors: [], questions: expect.any(Array) });
    expect(importQuiz(mk(200)).questions).toHaveLength(200);
    expect(importQuiz(mk(201)).errors.join(" ")).toMatch(/Tối đa 200 câu/);
  });

  it("JSON cũng đọc được và báo lỗi theo số câu", () => {
    const r = importQuiz(JSON.stringify([
      { prompt: "ok", options: [{ id: "a", text: "1" }, { id: "b", text: "2" }], correct: ["a"], timeLimitSec: null },
      { prompt: "lỗi", options: [{ id: "a", text: "1" }], correct: ["a"] },
    ]));
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0].timeLimitSec).toBeNull();
    expect(r.errors[0]).toMatch(/^Câu 2:/);
  });

  it("nội dung rỗng: không lỗi, không câu nào", () => {
    expect(importQuiz("  \n ")).toEqual({ questions: [], errors: [], total: 0 });
  });
});

import { tableToText } from "./quizImport";
describe("tableToText (dữ liệu đọc từ .xlsx)", () => {
  it("ô số, ô trống, ô có tab/ngoặc kép/xuống dòng đều qua bộ đọc đề nguyên vẹn", () => {
    const text = tableToText([
      ["type", "prompt", "a", "b", "c", "correct", "time", "points"],
      ["single", 'Có "ngoặc kép"\tvà tab', 2, 4, null, "B", 15, 100],
      ["multi", "Dòng 1\nDòng 2", 2, 3, 5, "A|C", "không giới hạn", null],
    ]);
    const r = importQuiz(text);
    expect(r.errors).toEqual([]);
    expect(r.questions[0]).toMatchObject({ prompt: 'Có "ngoặc kép"\tvà tab', correct: ["b"], timeLimitSec: 15 });
    expect(r.questions[0].options.map((o) => o.text)).toEqual(["2", "4"]);
    expect(r.questions[1]).toMatchObject({ prompt: "Dòng 1\nDòng 2", correct: ["a", "c"], timeLimitSec: null, points: 100 });
  });
});

describe("questionsToCsv: xuất rồi nhập lại ra đúng đề cũ", () => {
  it("đề mẫu đi vòng không đổi", async () => {
    const { questionsToCsv, importQuiz, SAMPLE_CSV } = await import("./quizImport");
    const first = importQuiz(SAMPLE_CSV);
    expect(first.errors).toEqual([]);
    const again = importQuiz(questionsToCsv(first.questions));
    expect(again.errors).toEqual([]);
    expect(again.questions).toEqual(first.questions);
  });
  it("giữ nguyên dấu phẩy, ngoặc kép và xuống dòng trong nội dung", async () => {
    const { questionsToCsv, importQuiz } = await import("./quizImport");
    const q = [{ type: "single" as const, prompt: 'Chọn "đúng", rồi\nxuống dòng', options: [{ id: "a", text: "1, 2" }, { id: "b", text: "x;y" }], correct: ["b"], timeLimitSec: null, points: 100 }];
    const r = importQuiz(questionsToCsv(q));
    expect(r.errors).toEqual([]);
    expect(r.questions[0].prompt).toBe(q[0].prompt);
    expect(r.questions[0].options).toEqual(q[0].options);
  });
});

describe("đề mẫu có công thức", () => {
  it("đọc được hết và giữ nguyên ký hiệu LaTeX", async () => {
    const { SAMPLE_MATH_CSV } = await import("./quizImport");
    const r = importQuiz(SAMPLE_MATH_CSV);
    expect(r.errors).toEqual([]);
    expect(r.questions).toHaveLength(7);
    expect(r.questions[0].prompt).toBe("Giá trị của $\\frac{1}{2} + \\frac{1}{3}$ là:");
    expect(r.questions[0].options[1].text).toBe("$\\frac{5}{6}$");
    expect(r.questions[3].correct).toEqual(["a", "b"]);
  });
});

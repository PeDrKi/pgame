// Mô hình cho trình soạn đề dạng biểu mẫu. Nội dung đề luôn lưu dạng văn bản (bảng/CSV); biểu mẫu chỉ là cách sửa khác:
// đọc văn bản thành các "bản nháp" câu hỏi (cho phép câu chưa hợp lệ để sửa dần) và ghi ngược lại thành CSV.
import type { ParsedQuestion } from "./wordParse";
import { checkQuestion, csvCell, MAX_POINTS, MAX_QUESTIONS, readTable, type QType } from "./quizImport";

export const LETTERS = ["a", "b", "c", "d"] as const;
export const TIME_PRESETS = [10, 15, 20, 30, 45, 60, 90, 120] as const;

export interface Draft {
  key: string;
  type: QType;
  prompt: string;
  options: [string, string, string, string]; // ô A-D; ô trống = không dùng (cần ít nhất A và B)
  correct: number[]; // chỉ số ô (0-3) là đáp án đúng
  time: string; // số giây ("20"), "none" = không giới hạn, hoặc chuỗi đang gõ dở
  points: string;
  explanation: string;
}

let seq = 0;
const newKey = () => `d${Date.now().toString(36)}${(seq++).toString(36)}`;

export const blankDraft = (): Draft => ({ key: newKey(), type: "single", prompt: "", options: ["", "", "", ""], correct: [], time: "20", points: "100", explanation: "" });

/** Bản nháp chưa có chữ nào (bỏ qua khi ghi ra văn bản để câu trống không báo lỗi). */
export const isBlankDraft = (d: Draft) => !d.prompt.trim() && d.options.every((o) => !o.trim()) && !d.explanation.trim() && d.correct.length === 0;

const UNLIMITED = new Set(["0", "inf", "infinity", "∞", "unlimited", "khonggioihan", "khônggiớihạn", "kgh"]);

/** Đọc văn bản đề thành các bản nháp. Không làm mất câu nào, kể cả câu đang sai. `error` có giá trị khi không đọc được cấu trúc (ví dụ thiếu dòng tiêu đề). */
export function textToDrafts(text: string): { drafts: Draft[]; error: string | null } {
  const { rows, error } = readTable(text);
  if (error) return { drafts: [], error };
  const drafts = rows.map((r): Draft => {
    const t = r.time.toLowerCase().replace(/\s+/g, "");
    return {
      key: newKey(),
      type: r.type.toLowerCase() === "multi" ? "multi" : "single",
      prompt: r.prompt,
      options: [r.a, r.b, r.c, r.d],
      correct: [...new Set(r.correct.toLowerCase().split(/[|,;\s]+/).filter(Boolean).map((c) => LETTERS.indexOf(c as (typeof LETTERS)[number])).filter((i) => i >= 0))].sort(),
      time: t === "" ? "20" : UNLIMITED.has(t) ? "none" : t.replace(/(giây|giay|s)$/, ""),
      points: r.points === "" ? "100" : r.points,
      explanation: r.explanation,
    };
  });
  return { drafts, error: null };
}

/** Ghi các bản nháp thành CSV (cùng định dạng file mẫu). Không có chữ nào thì trả về chuỗi rỗng. */
export function draftsToText(drafts: Draft[]): string {
  const used = drafts.filter((d) => !isBlankDraft(d));
  if (used.length === 0) return "";
  const rows = [["type", "prompt", "a", "b", "c", "d", "correct", "time", "points", "explanation"]];
  for (const d of used) {
    rows.push([d.type, d.prompt, ...d.options, d.correct.map((i) => LETTERS[i]).join("|"), d.time === "none" ? "không giới hạn" : d.time, d.points, d.explanation]);
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

/** Lỗi của một câu (rỗng nếu hợp lệ): dùng đúng bộ kiểm tra lúc nhập file nên kết quả luôn khớp với nút Lưu. */
export function draftIssue(d: Draft): string | null {
  try {
    const tt = d.time === "none" ? "không giới hạn" : d.time;
    checkQuestion({
      type: d.type,
      prompt: d.prompt,
      options: LETTERS.map((id, i) => ({ id, text: d.options[i].trim() })).filter((o) => o.text),
      correct: d.correct.map((i) => LETTERS[i]),
      timeLimitSec: tt,
      points: d.points,
      explanation: d.explanation,
    });
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** Đổi kiểu câu: về "một đáp án đúng" thì chỉ giữ đáp án đúng đầu tiên. */
export const withType = (d: Draft, type: QType): Draft => ({ ...d, type, correct: type === "single" ? d.correct.slice(0, 1) : d.correct });

/** Bấm chọn đáp án đúng ở ô i. */
export function toggleCorrect(d: Draft, i: number): Draft {
  if (d.type === "single") return { ...d, correct: [i] };
  return { ...d, correct: d.correct.includes(i) ? d.correct.filter((x) => x !== i) : [...d.correct, i].sort() };
}

export const canAdd = (n: number) => n < MAX_QUESTIONS;
export { MAX_POINTS };

/** Chuyển các câu đọc được từ văn bản Word thành bản nháp biểu mẫu (câu thiếu đáp án vẫn giữ để sửa). */
export function parsedToDrafts(qs: ParsedQuestion[], def: { time: string; points: string }): Draft[] {
  return qs.map((q) => {
    const opts = q.options.slice(0, 4);
    while (opts.length < 4) opts.push("");
    const correct = q.correct.filter((i) => i < 4);
    return { key: newKey(), type: correct.length > 1 ? "multi" : "single", prompt: q.prompt, options: opts as Draft["options"], correct, time: def.time, points: def.points, explanation: q.explanation };
  });
}

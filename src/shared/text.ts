import type { QuizQuestion } from "./quiz";

/** Chuẩn hóa để tìm kiếm: bỏ dấu tiếng Việt, đ→d, chữ thường, gộp khoảng trắng. "Hành tinh" và "hanh tinh" cho cùng kết quả. */
export const fold = (s: string): string =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/\s+/g, " ").trim();

export const MAX_TAGS = 8;
export const MAX_TAG_LEN = 24;

/** Thẻ (tag) của đề: bỏ trống/trùng (không phân biệt hoa thường, dấu), tối đa 8 thẻ mỗi thẻ 24 ký tự. Không phải mảng thì trả null. */
export function cleanTags(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of raw) {
    if (typeof t !== "string") continue;
    const v = t.trim().replace(/^#+/, "").replace(/\s+/g, " ").slice(0, MAX_TAG_LEN).trim();
    const k = fold(v);
    if (!v || seen.has(k)) continue;
    seen.add(k);
    out.push(v);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

/** Văn bản dùng để tìm trong nội dung đề (tên, danh mục, thẻ, câu hỏi, đáp án, giải thích), đã chuẩn hóa. */
export function quizSearchText(title: string, category: string, tags: string[], questions: QuizQuestion[]): string {
  const parts = [title, category, ...tags];
  for (const q of questions) {
    parts.push(q.prompt);
    for (const o of q.options) parts.push(o.text);
    if (q.explanation) parts.push(q.explanation);
  }
  return fold(parts.join(" \n ")).slice(0, 300_000);
}

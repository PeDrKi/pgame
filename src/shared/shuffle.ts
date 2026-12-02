// Đảo thứ tự câu hỏi / đáp án theo hạt giống cố định: cùng (phòng, học sinh, câu) luôn ra cùng một thứ tự,
// nên học sinh nối lại sau khi rớt mạng vẫn thấy đúng bố cục cũ mà server không phải lưu thêm gì.
import type { QuizQuestion } from "./quiz";

/** Băm chuỗi thành số 32 bit (FNV-1a). */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Bộ sinh số giả ngẫu nhiên mulberry32 (đủ tốt để xáo trộn, chạy y hệt ở mọi nơi). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hoán vị của 0..n-1 theo hạt giống (Fisher–Yates). */
export function permutation(n: number, seed: string): number[] {
  const r = rng(hash32(seed));
  const p = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  return p;
}

export function shuffled<T>(arr: readonly T[], seed: string): T[] {
  return permutation(arr.length, seed).map((i) => arr[i]);
}

// Đáp án kiểu "Tất cả các ý trên", "Cả A và B", "Đáp án C"... phụ thuộc vị trí nên không được đảo.
const POSITIONAL = /(tất cả|cả hai|cả\s*[a-d]\b|\b[a-d]\s*(và|,|&|hoặc)\s*[a-d]\b|đều đúng|đều sai|đáp án\s*[a-d]\b|phương án\s*[a-d]\b|ý\s*[a-d]\b|không\s*(có\s*)?(đáp án|phương án|ý)\s*nào|các ý trên|các đáp án trên|none of the above|all of the above|both)/i;

/** Câu này có nên giữ nguyên thứ tự đáp án không (có đáp án nói về vị trí, hoặc chỉ là Đúng/Sai). */
export function keepOptionOrder(q: Pick<QuizQuestion, "options">): boolean {
  if (q.options.length < 3) return true; // Đúng/Sai và câu 2 phương án: đảo cũng không giúp gì thêm, lại dễ gây rối
  return q.options.some((o) => POSITIONAL.test(o.text));
}

/** Đáp án của câu này theo thứ tự riêng của một học sinh (id của đáp án giữ nguyên, chỉ đổi vị trí hiển thị). */
export function optionsFor(q: QuizQuestion, enabled: boolean, seed: string): QuizQuestion["options"] {
  if (!enabled || keepOptionOrder(q)) return q.options;
  return shuffled(q.options, seed);
}

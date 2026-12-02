import { describe, expect, it } from "vitest";
import { keepOptionOrder, optionsFor, permutation, shuffled } from "./shuffle";
import type { QuizQuestion } from "./quiz";

const q = (texts: string[]): QuizQuestion => ({
  type: "single",
  prompt: "x",
  options: texts.map((t, i) => ({ id: "abcd"[i], text: t })),
  correct: ["a"],
  timeLimitSec: 20,
  points: 100,
});

describe("permutation", () => {
  it("là hoán vị đầy đủ của 0..n-1", () => {
    for (const n of [1, 2, 4, 15, 100]) {
      const p = permutation(n, "seed" + n);
      expect([...p].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
    }
  });
  it("cùng hạt giống thì cùng kết quả, khác hạt giống thì (hầu như) khác", () => {
    expect(permutation(20, "a|b")).toEqual(permutation(20, "a|b"));
    expect(permutation(20, "a|b")).not.toEqual(permutation(20, "a|c"));
  });
  it("trải đều: mỗi phần tử xuất hiện ở mọi vị trí trong ~1000 lần thử (không lệch hẳn)", () => {
    const counts = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
    for (let i = 0; i < 2000; i++) permutation(4, "k" + i).forEach((v, pos) => counts[v][pos]++);
    for (const row of counts) for (const c of row) expect(c).toBeGreaterThan(350); // kỳ vọng 500
  });
  it("hai học sinh cạnh nhau thấy thứ tự đáp án khác nhau với xác suất cao", () => {
    let same = 0;
    for (let i = 0; i < 500; i++) if (permutation(4, `room|p${i}|3`).join() === permutation(4, `room|p${i + 1}|3`).join()) same++;
    expect(same).toBeLessThan(60); // ngẫu nhiên: 1/24 ≈ 21
  });
});

describe("keepOptionOrder / optionsFor", () => {
  it("giữ nguyên với đáp án nói về vị trí", () => {
    expect(keepOptionOrder(q(["1", "2", "3", "Tất cả các đáp án trên"]))).toBe(true);
    expect(keepOptionOrder(q(["x", "y", "Cả A và B", "z"]))).toBe(true);
    expect(keepOptionOrder(q(["x", "y", "z", "Không có đáp án nào đúng"]))).toBe(true);
    expect(keepOptionOrder(q(["x", "y", "z", "Đáp án B"]))).toBe(true);
    expect(keepOptionOrder(q(["a", "b", "c", "All of the above"]))).toBe(true);
  });
  it("giữ nguyên với câu Đúng/Sai (2 phương án)", () => {
    expect(keepOptionOrder(q(["Đúng", "Sai"]))).toBe(true);
  });
  it("đảo với câu thường", () => {
    expect(keepOptionOrder(q(["Hà Nội", "Huế", "Đà Nẵng", "Cần Thơ"]))).toBe(false);
  });
  it("đảo mà không mất hay đổi id đáp án", () => {
    const base = q(["Hà Nội", "Huế", "Đà Nẵng", "Cần Thơ"]);
    const out = optionsFor(base, true, "s1");
    expect(out.map((o) => o.id).sort()).toEqual(["a", "b", "c", "d"]);
    for (const o of out) expect(base.options.find((x) => x.id === o.id)!.text).toBe(o.text);
    expect(optionsFor(base, false, "s1")).toEqual(base.options);
  });
});

describe("shuffled", () => {
  it("không đổi mảng gốc", () => {
    const a = [1, 2, 3, 4, 5];
    shuffled(a, "z");
    expect(a).toEqual([1, 2, 3, 4, 5]);
  });
});

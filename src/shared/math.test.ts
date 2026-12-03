import { describe, expect, it } from "vitest";
import { hasMath, splitMath } from "./math";

const kinds = (t: string) => splitMath(t).map((p) => (p.math ? (p.display ? "D:" : "M:") : "T:") + p.value);

describe("splitMath", () => {
  it("chữ thường giữ nguyên", () => { expect(kinds("Thủ đô là gì?")).toEqual(["T:Thủ đô là gì?"]); expect(hasMath("không có")).toBe(false); });
  it("công thức cùng dòng", () => { expect(kinds("Tính $x^2 + 1$ khi $x=2$")).toEqual(["T:Tính ", "M:x^2 + 1", "T: khi ", "M:x=2"]); });
  it("công thức riêng dòng $$", () => { expect(kinds("Cho $$\\frac{a}{b}$$ rồi tính")).toEqual(["T:Cho ", "D:\\frac{a}{b}", "T: rồi tính"]); });
  it("tiền tệ không bị nhận nhầm", () => {
    expect(kinds("Giá 5$ và 6$ mỗi cái")).toEqual(["T:Giá 5$ và 6$ mỗi cái"]);
    expect(kinds("Giá $5 và $6")).toEqual(["T:Giá $5 và $6"]);
    expect(hasMath("Giá 5$ và 6$ mỗi cái")).toBe(false);
  });
  it("\\$ là dấu đô la", () => { expect(kinds("Giá \\$5 và $a$")).toEqual(["T:Giá $5 và ", "M:a"]); });
  it("không có dấu đóng thì giữ nguyên", () => { expect(kinds("Số $x chưa đóng")).toEqual(["T:Số $x chưa đóng"]); expect(kinds("$$a")).toEqual(["T:$$a"]); });
  it("không bắc cầu qua dòng với công thức cùng dòng", () => { expect(kinds("a $b\nc$ d")).toEqual(["T:a $b\nc$ d"]); });
  it("dấu \\ trong công thức không làm hỏng việc tìm dấu đóng", () => { expect(kinds("$a\\$b$ xong")).toEqual(["M:a\\$b", "T: xong"]); });
  it("công thức dạng phân số, căn, mũ", () => { expect(kinds("$\\sqrt{x}$")).toEqual(["M:\\sqrt{x}"]); expect(hasMath("$\\frac{1}{2}$")).toBe(true); });
});

/**
 * Tách văn bản có công thức toán kiểu LaTeX: $x^2$ (cùng dòng) và $$\frac{a}{b}$$ (riêng dòng).
 * Quy tắc để câu chữ thường không bị nhận nhầm: dấu $ mở không đứng trước khoảng trắng, dấu $ đóng không đứng sau
 * khoảng trắng và không đứng trước chữ số ("giá 5$ và 6$" vẫn là chữ thường). Muốn in đúng ký tự $ thì viết \$.
 */
export interface MathPart { math: boolean; display: boolean; value: string }

export function splitMath(text: string): MathPart[] {
  const out: MathPart[] = [];
  let buf = "";
  const flush = () => { if (buf) { out.push({ math: false, display: false, value: buf }); buf = ""; } };
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === "\\" && text[i + 1] === "$") { buf += "$"; i += 2; continue; }
    if (c === "$") {
      const display = text[i + 1] === "$";
      const open = display ? 2 : 1;
      // tìm dấu đóng
      let j = i + open;
      let end = -1;
      while (j < text.length) {
        if (text[j] === "\\") { j += 2; continue; }
        if (text[j] === "$" && (!display || text[j + 1] === "$")) { end = j; break; }
        if (!display && text[j] === "\n") break;
        j++;
      }
      if (end > i + open) {
        const body = text.slice(i + open, end);
        const next = text[end + open];
        const okInline = !/^\s/.test(body) && !/\s$/.test(body) && !(next !== undefined && /[0-9]/.test(next));
        if (display ? body.trim().length > 0 : okInline) {
          flush();
          out.push({ math: true, display, value: body.trim() });
          i = end + open;
          continue;
        }
      }
    }
    buf += c;
    i++;
  }
  flush();
  return out;
}

/** Có chứa công thức không (để quyết định có cần tải thư viện hiển thị hay không). */
export const hasMath = (text: string) => text.includes("$") && splitMath(text).some((p) => p.math);

import { describe, expect, it } from "vitest";
import { buildXlsx, colName, crc32, sheetNames } from "./xlsxWrite";

/** Đọc lại danh sách file trong gói ZIP bằng thư mục trung tâm, kiểm CRC. */
function entries(b: Uint8Array) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let e = b.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  expect(e).toBeGreaterThanOrEqual(0);
  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const out: Record<string, string> = {};
  for (let i = 0; i < n; i++) {
    expect(dv.getUint32(p, true)).toBe(0x02014b50);
    const crc = dv.getUint32(p + 16, true), size = dv.getUint32(p + 24, true), nl = dv.getUint16(p + 28, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
    const lnl = dv.getUint16(off + 26, true), lel = dv.getUint16(off + 28, true);
    const data = b.subarray(off + 30 + lnl + lel, off + 30 + lnl + lel + size);
    expect(crc32(data)).toBe(crc);
    out[name] = new TextDecoder().decode(data);
    p += 46 + nl;
  }
  return out;
}

describe("xlsxWrite", () => {
  it("crc32 đúng giá trị chuẩn", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
  it("tên cột", () => {
    expect([0, 25, 26, 27, 701, 702].map(colName)).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  });
  it("tên sheet hợp lệ, không trùng, tối đa 31 ký tự", () => {
    const n = sheetNames(["Xếp hạng", "xếp hạng", "a/b:c*?[x]", "", "x".repeat(40), "x".repeat(40)]);
    expect(n[1]).toBe("xếp hạng (2)");
    expect(n[2]).toBe("a b c x");
    expect(n[3]).toBe("Sheet4");
    expect(n.every((s) => s.length <= 31 && !/[[\]:*?/\\]/.test(s))).toBe(true);
    expect(new Set(n.map((s) => s.toLowerCase())).size).toBe(n.length);
  });
  it("gói hợp lệ: đủ phần bắt buộc, CRC khớp, chữ Việt và ký tự đặc biệt được thoát", () => {
    const b = buildXlsx([
      { name: "Điểm", rows: [["Tên", "Điểm"], ["Nguyễn <A> & \"B\"", 120], ["=1+1", 5.5], ["dòng 1\ndòng 2", null], ["có \u0000 điều khiển", NaN]] },
      { name: "Trống", rows: [] },
    ]);
    const f = entries(b);
    expect(Object.keys(f).sort()).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]);
    const s1 = f["xl/worksheets/sheet1.xml"];
    expect(s1).toContain("Nguyễn &lt;A&gt; &amp; &quot;B&quot;");
    expect(s1).toContain('<c r="B2"><v>120</v></c>');
    expect(s1).toContain('<c r="B3"><v>5.5</v></c>');
    expect(s1).toMatch(/<c r="A3" t="inlineStr"><is><t[^>]*>=1\+1<\/t>/); // chữ bắt đầu bằng "=" vẫn là chữ, không thành công thức
    expect(s1).toContain('s="1"'); // tiêu đề
    expect(s1).toContain('<pane ySplit="1"');
    expect(s1).toContain('<autoFilter ref="A1:B5"/>');
    expect(s1).not.toContain("\u0000");
    expect(s1).not.toContain("<v>NaN</v>");
    expect(f["xl/workbook.xml"]).toContain('name="Điểm"');
  });
  it("không có dữ liệu vẫn tạo được file", () => {
    expect(Object.keys(entries(buildXlsx([])))).toContain("xl/worksheets/sheet1.xml");
  });
});

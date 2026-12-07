// Đọc file .xlsx trong kiểm thử (không cần Python): tên sheet, giá trị ô, hàng cố định.
import { readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";
import { readSheet } from "read-excel-file/node";

export async function inspectXlsx(path) {
  const files = unzipSync(new Uint8Array(readFileSync(path)));
  const wb = strFromU8(files["xl/workbook.xml"]);
  const sheets = [...wb.matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"'));
  const rows = async (name) => (await readSheet(path, name)).map((r) => r.map((c) => (c === undefined ? null : c)));
  const freeze = (i) => {
    const xml = strFromU8(files[`xl/worksheets/sheet${i + 1}.xml`] ?? new Uint8Array());
    return /<pane[^>]*state="frozen"/.test(xml) ? (xml.match(/<pane[^>]*topLeftCell="([A-Z]+\d+)"/) || [])[1] ?? "?" : null;
  };
  return { sheets, rows, freeze };
}

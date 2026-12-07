import { describe, expect, it } from "vitest";
import { readSheet } from "read-excel-file/browser";
import { buildXlsx } from "../shared/xlsxWrite";
import { parseQuiz, questionsToCsv, parseTable, tableToText } from "./quizImport";

// Đọc lại file do bộ ghi tạo ra bằng chính thư viện đọc .xlsx của ứng dụng (gần nhất với việc mở thật trong Excel).
describe("xlsx ghi ra đọc lại được", () => {
  it("giữ nguyên chữ Việt, số, xuống dòng", async () => {
    const buf = new Blob([buildXlsx([{ name: "Điểm", rows: [["Tên", "Điểm", "Ghi chú"], ["Nguyễn Văn A", 120, "dòng 1\ndòng 2"], ["=SUM(1,2)", 5.5, null]] }]) as BlobPart]);
    const rows = (await readSheet(buf)) as unknown[][];
    expect(rows[0].slice(0, 3)).toEqual(["Tên", "Điểm", "Ghi chú"]);
    expect(rows[1].slice(0, 3)).toEqual(["Nguyễn Văn A", 120, "dòng 1\ndòng 2"]);
    expect(rows[2][0]).toBe("=SUM(1,2)");
    expect(rows[2][1]).toBe(5.5);
  });
  it("đề xuất ra .xlsx rồi nhập lại ra đúng đề cũ", async () => {
    const qs = parseQuiz(`type,prompt,a,b,c,d,correct,time,points,explanation
single,"Thủ đô, của Việt Nam?",Hà Nội,Huế,Đà Nẵng,Cần Thơ,a,15,100,"Hà Nội, từ 1010"
multi,Chọn số chẵn $x^2$,2,3,4,5,"a,c",20,150,
single,Đúng hay sai?,Đúng,Sai,,,b,,100,`);
    const table = parseTable(questionsToCsv(qs));
    const buf = new Blob([buildXlsx([{ name: "Đề thi", rows: table }]) as BlobPart]);
    const back = parseQuiz(tableToText((await readSheet(buf)) as unknown[][]));
    expect(back).toEqual(qs);
  });
});

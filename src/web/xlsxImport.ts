import { tableToText } from "./quizImport";

/** Đọc sheet đầu tiên của file .xlsx và trả về văn bản (phân cách tab) để đưa vào bộ đọc đề. */
export async function xlsxToText(file: File): Promise<string> {
  const { readSheet } = await import("read-excel-file/browser");
  const rows = (await readSheet(file)) as unknown[][];
  return tableToText(rows);
}

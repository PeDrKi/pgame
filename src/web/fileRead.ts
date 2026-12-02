import { xlsxToText } from "./xlsxImport";

/** Đọc file đề (.xlsx, .csv, .tsv, .txt, .json) thành văn bản. Lỗi ném ra thông báo tiếng Việt. */
export async function readQuizFile(f: File): Promise<string> {
  if (/\.xls$/i.test(f.name)) throw new Error("Chưa đọc được file .xls (Excel đời cũ). Hãy mở trong Excel và lưu lại thành .xlsx hoặc CSV.");
  try {
    return /\.xlsx$/i.test(f.name) ? await xlsxToText(f) : await f.text();
  } catch {
    throw new Error(`Không đọc được file "${f.name}". Hãy kiểm tra file có bị hỏng không, hoặc lưu lại thành .xlsx / CSV rồi thử lại.`);
  }
}

/** Tên đề gợi ý từ tên file: bỏ đuôi, đổi - và _ thành khoảng trắng. */
export function titleFromFileName(name: string): string {
  return name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

// Nhập cả đề từ CSV / dán từ Excel hoặc Google Sheets (tab) / JSON.
// Mỗi câu: đề bài + 2 đến 4 phương án; thời gian từ 10 giây hoặc không giới hạn; điểm cơ bản.

export type QType = "single" | "multi";
export interface QuizQuestion {
  type: QType;
  prompt: string;
  options: { id: string; text: string }[];
  correct: string[];
  timeLimitSec: number | null; // null = không giới hạn thời gian
  points: number; // điểm cơ bản
  explanation?: string;
}

export const MIN_TIME_LIMIT_SEC = 10;
export const MAX_TIME_LIMIT_SEC = 3600;
export const MAX_QUESTIONS = 200;
export const DEFAULT_POINTS = 100;
export const MAX_POINTS = 200;

export interface ImportReport {
  questions: QuizQuestion[]; // các câu hợp lệ
  errors: string[]; // mọi lỗi tìm thấy, mỗi lỗi ghi rõ số dòng/câu
  total: number; // tổng số dòng câu hỏi đã đọc
}

// ---------- Đọc bảng ----------

/** Excel ở máy tiếng Việt thường lưu CSV bằng dấu ";"; dán từ Excel/Google Sheets thì dùng tab. */
export function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/).find((l) => l.trim() !== "") ?? ""; // dòng có chữ đầu tiên (có thể có dòng trống ở đầu)
  const counts: [string, number][] = [
    ["\t", first.split("\t").length],
    [";", first.split(";").length],
    [",", first.split(",").length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 1 ? counts[0][0] : ",";
}

export function parseTable(text: string, delim = detectDelimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') inQ = false;
      else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      rows.push(row); // giữ cả dòng trống để số dòng báo lỗi khớp với file gốc
      row = [];
    } else cell += c;
  }
  row.push(cell);
  rows.push(row);
  while (rows.length && rows[rows.length - 1].every((x) => x.trim() === "")) rows.pop();
  return rows;
}

const isBlankRow = (r: string[]) => r.every((x) => x.trim() === "");

// Tên cột: chấp nhận cả tiếng Anh và tiếng Việt (không phân biệt hoa thường, bỏ dấu cách thừa)
const HEADER_ALIASES: Record<string, string> = {
  type: "type", loai: "type", "loại": "type",
  prompt: "prompt", question: "prompt", "đềbài": "prompt", "câuhỏi": "prompt", "debai": "prompt", cauhoi: "prompt",
  a: "a", b: "b", c: "c", d: "d",
  "phươngána": "a", "phươngánb": "b", "phươngánc": "c", "phươngánd": "d",
  correct: "correct", answer: "correct", "đápán": "correct", "đápánđúng": "correct", dapan: "correct",
  time: "time", "thờigian": "time", thoigian: "time",
  points: "points", point: "points", "điểm": "points", "điểmcơbản": "points", diem: "points",
  explanation: "explanation", "giảithích": "explanation", giaithich: "explanation",
};
const normHeader = (h: string) => h.replace(/^\uFEFF/, "").toLowerCase().replace(/\s+/g, "");

const UNLIMITED = new Set(["0", "inf", "infinity", "∞", "unlimited", "khonggioihan", "khônggiớihạn", "kgh"]);

function parseTime(raw: unknown): number | null {
  if (raw === null) return null;
  if (raw === undefined || String(raw).trim() === "") return 20;
  const t = String(raw).toLowerCase().replace(/\s+/g, "");
  if (UNLIMITED.has(t)) return null;
  const n = Number(t.replace(/(giây|giay|s)$/, ""));
  if (!Number.isFinite(n)) throw new Error(`thời gian "${raw}" không hợp lệ (nhập số giây từ ${MIN_TIME_LIMIT_SEC} hoặc "không giới hạn")`);
  if (n < MIN_TIME_LIMIT_SEC) throw new Error(`thời gian tối thiểu là ${MIN_TIME_LIMIT_SEC} giây (đang là ${n})`);
  if (n > MAX_TIME_LIMIT_SEC) throw new Error(`thời gian tối đa là ${MAX_TIME_LIMIT_SEC} giây hoặc "không giới hạn"`);
  return n;
}

/** Kiểm tra và chuẩn hóa một câu; ném lỗi tiếng Việt (chưa kèm số dòng). */
export function checkQuestion(q: any): QuizQuestion {
  const type = String(q.type || "single").toLowerCase() as QType;
  if (type !== "single" && type !== "multi") throw new Error('type chỉ được là "single" hoặc "multi"');
  const prompt = String(q.prompt ?? "").trim();
  if (!prompt) throw new Error("thiếu đề bài");
  if (prompt.length > 500) throw new Error("đề bài dài quá 500 ký tự");
  const options = Array.isArray(q.options) ? q.options : [];
  if (options.length < 2 || options.length > 4) throw new Error(`cần từ 2 đến 4 phương án (đang có ${options.length})`);
  const ids = new Set<string>();
  const opts = options.map((o: any) => {
    const id = String(o?.id ?? "").toLowerCase();
    const text = String(o?.text ?? "").trim();
    if (!id || !text) throw new Error("phương án không được để trống");
    if (text.length > 200) throw new Error("phương án dài quá 200 ký tự");
    if (ids.has(id)) throw new Error(`trùng mã phương án "${id}"`);
    ids.add(id);
    return { id, text };
  });
  const correct: string[] = Array.isArray(q.correct) ? q.correct.map((c: unknown) => String(c).toLowerCase()) : [];
  if (correct.length === 0) throw new Error("thiếu đáp án đúng");
  if (!correct.every((c) => ids.has(c))) throw new Error(`đáp án đúng "${correct.join("|")}" không khớp các phương án (${[...ids].join(", ")})`);
  if (new Set(correct).size !== correct.length) throw new Error("đáp án đúng bị lặp");
  if (type === "single" && correct.length !== 1) throw new Error('câu "single" chỉ có đúng một đáp án đúng (dùng "multi" nếu có nhiều)');
  const timeLimitSec = parseTime(q.timeLimitSec);
  const points = q.points === undefined || String(q.points).trim() === "" ? DEFAULT_POINTS : Number(q.points);
  if (!(points >= 0 && points <= MAX_POINTS)) throw new Error(`điểm cơ bản phải từ 0 đến ${MAX_POINTS}`);
  return { type, prompt, options: opts, correct, timeLimitSec, points, explanation: q.explanation ? String(q.explanation).trim() : undefined };
}

/** Đọc cả đề, gom MỌI lỗi (không dừng ở lỗi đầu tiên) để giảng viên sửa một lượt. */
export function importQuiz(raw: string): ImportReport {
  const text = raw.replace(/^\uFEFF/, ""); // không cắt dòng trống ở đầu để số dòng báo lỗi khớp file gốc
  if (!text.trim()) return { questions: [], errors: [], total: 0 };
  const questions: QuizQuestion[] = [];
  const errors: string[] = [];

  if (text.trimStart().startsWith("[")) {
    let data: unknown;
    try { data = JSON.parse(text); } catch { return { questions: [], errors: ["JSON không đúng định dạng."], total: 0 }; }
    if (!Array.isArray(data) || data.length === 0) return { questions: [], errors: ["JSON phải là danh sách câu hỏi."], total: 0 };
    data.forEach((q, i) => {
      try { questions.push(checkQuestion(q)); } catch (e) { errors.push(`Câu ${i + 1}: ${(e as Error).message}`); }
    });
    if (data.length > MAX_QUESTIONS) errors.push(`Tối đa ${MAX_QUESTIONS} câu mỗi đề (đang có ${data.length}).`);
    return { questions, errors, total: data.length };
  }

  const rows = parseTable(text);
  const headerIdx = rows.findIndex((r) => !isBlankRow(r)); // dòng tiêu đề = dòng có chữ đầu tiên
  if (headerIdx < 0) return { questions: [], errors: [], total: 0 };
  const colOf: Record<string, number> = {};
  rows[headerIdx].forEach((h, i) => {
    const key = HEADER_ALIASES[normHeader(h)];
    if (key && !(key in colOf)) colOf[key] = i;
  });
  const missing = ["prompt", "a", "b", "correct"].filter((k) => !(k in colOf));
  if (missing.length) {
    return {
      questions: [],
      errors: [`Dòng đầu tiên phải là tiêu đề cột. Còn thiếu cột: ${missing.join(", ")}. Hãy tải file mẫu để xem đúng định dạng.`],
      total: 0,
    };
  }
  let total = 0;
  rows.forEach((r, idx) => {
    if (idx <= headerIdx || isBlankRow(r)) return;
    total++;
    const get = (k: string) => (k in colOf ? (r[colOf[k]] ?? "").trim() : "");
    try {
      questions.push(
        checkQuestion({
          type: get("type") || "single",
          prompt: get("prompt"),
          options: ["a", "b", "c", "d"].filter((id) => get(id)).map((id) => ({ id, text: get(id) })),
          correct: get("correct").split(/[|,;\s]+/).filter(Boolean),
          timeLimitSec: get("time"),
          points: get("points"),
          explanation: get("explanation"),
        }),
      );
    } catch (e) {
      errors.push(`Dòng ${idx + 1}: ${(e as Error).message}`); // idx tính từ 0 nên +1 = số dòng thật trong file
    }
  });
  if (total === 0) errors.push("Không có dòng câu hỏi nào bên dưới dòng tiêu đề.");
  if (total > MAX_QUESTIONS) errors.push(`Tối đa ${MAX_QUESTIONS} câu mỗi đề (đang có ${total}).`);
  return { questions, errors, total };
}

/** Đọc đề thành các dòng đã gắn tên cột (type, prompt, a-d, correct, time, points, explanation), KHÔNG kiểm tra giá trị: dùng cho trình soạn dạng biểu mẫu, nơi câu chưa hợp lệ vẫn phải giữ nguyên để sửa. */
export function readTable(raw: string): { rows: Record<string, string>[]; error: string | null } {
  const text = raw.replace(/^\uFEFF/, "");
  if (!text.trim()) return { rows: [], error: null };
  if (text.trimStart().startsWith("[")) {
    let data: unknown;
    try { data = JSON.parse(text); } catch { return { rows: [], error: "Nội dung là JSON nhưng không đúng định dạng." }; }
    if (!Array.isArray(data)) return { rows: [], error: "JSON phải là danh sách câu hỏi." };
    const rows = data.map((q: any) => {
      const r: Record<string, string> = { type: String(q?.type ?? ""), prompt: String(q?.prompt ?? ""), correct: Array.isArray(q?.correct) ? q.correct.join("|") : "", time: q?.timeLimitSec === null ? "không giới hạn" : String(q?.timeLimitSec ?? ""), points: String(q?.points ?? ""), explanation: String(q?.explanation ?? "") };
      for (const id of ["a", "b", "c", "d"]) r[id] = "";
      if (Array.isArray(q?.options)) for (const o of q.options) { const id = String(o?.id ?? "").toLowerCase(); if (id in r && ["a", "b", "c", "d"].includes(id)) r[id] = String(o?.text ?? ""); }
      return r;
    });
    return { rows, error: null };
  }
  const table = parseTable(text);
  const headerIdx = table.findIndex((r) => !isBlankRow(r));
  if (headerIdx < 0) return { rows: [], error: null };
  const colOf: Record<string, number> = {};
  table[headerIdx].forEach((h, i) => { const key = HEADER_ALIASES[normHeader(h)]; if (key && !(key in colOf)) colOf[key] = i; });
  const missing = ["prompt", "a", "b", "correct"].filter((k) => !(k in colOf));
  if (missing.length) return { rows: [], error: `Dòng đầu tiên phải là tiêu đề cột, còn thiếu cột: ${missing.join(", ")}.` };
  const rows: Record<string, string>[] = [];
  table.forEach((r, idx) => {
    if (idx <= headerIdx || isBlankRow(r)) return;
    const o: Record<string, string> = {};
    for (const k of ["type", "prompt", "a", "b", "c", "d", "correct", "time", "points", "explanation"]) o[k] = k in colOf ? (r[colOf[k]] ?? "").trim() : "";
    rows.push(o);
  });
  return { rows, error: null };
}

/** Giữ cho code cũ: ném lỗi đầu tiên nếu có. */
export function parseQuiz(text: string): QuizQuestion[] {
  const r = importQuiz(text);
  if (r.errors.length) throw new Error(r.errors[0]);
  if (r.questions.length === 0) throw new Error("Chưa có nội dung quiz.");
  return r.questions;
}

/** Chuyển bảng (ví dụ đọc từ .xlsx) thành văn bản phân cách bằng tab để hiển thị/sửa trong khung nội dung. */
export function tableToText(rows: unknown[][]): string {
  const q = (v: unknown) => {
    const t = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
    return /[\t\r\n"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return rows.map((r) => r.map(q).join("\t")).join("\n");
}

// ---------- File mẫu ----------

export const SAMPLE_CSV = `type,prompt,a,b,c,d,correct,time,points,explanation
single,Thủ đô của Việt Nam là gì?,Hà Nội,Huế,Đà Nẵng,Cần Thơ,a,15,100,Hà Nội là thủ đô từ năm 1010.
single,Nước sôi ở 100°C ở áp suất khí quyển chuẩn.,Đúng,Sai,,,a,10,100,Câu chỉ có 2 phương án.
single,Hành tinh nào gần Mặt Trời nhất?,Sao Kim,Sao Thủy,Trái Đất,,b,không giới hạn,100,Câu này không giới hạn thời gian nên giảng viên bấm Kết thúc câu.
multi,Những số nào là số nguyên tố?,2,4,7,9,a|c,20,100,2 và 7 chỉ chia hết cho 1 và chính nó.
single,2 + 3 x 4 bằng bao nhiêu?,14,20,24,,a,20,150,Nhân trước cộng sau. Câu này có điểm cơ bản cao hơn.
`;

/** Đề mẫu có công thức toán: viết công thức giữa hai dấu $ (kiểu LaTeX); muốn in đúng dấu đô la thì viết \$. */
export const SAMPLE_MATH_CSV = `type,prompt,a,b,c,d,correct,time,points,explanation
single,Giá trị của $\\frac{1}{2} + \\frac{1}{3}$ là:,$\\frac{2}{5}$,$\\frac{5}{6}$,$\\frac{1}{5}$,$\\frac{3}{6}$,b,30,100,Quy đồng: $\\frac{3}{6} + \\frac{2}{6} = \\frac{5}{6}$.
single,Nghiệm của phương trình $x^2 - 5x + 6 = 0$ là:,$x=1$ hoặc $x=6$,$x=2$ hoặc $x=3$,$x=-2$ hoặc $x=-3$,$x=2$ hoặc $x=-3$,b,40,100,Phân tích thành $(x-2)(x-3)=0$.
single,Đạo hàm của $f(x)=x^3$ là:,$3x^2$,$x^2$,$3x$,$x^3$,a,20,100,Công thức $(x^n)'=nx^{n-1}$.
multi,Những số nào là nghiệm của $x^2=4$?,$2$,$-2$,$4$,$0$,a|b,25,100,Vì $2^2=(-2)^2=4$.
single,Giá trị của $\\sqrt{49}$ bằng:,$7$,$-7$,$\\pm 7$,,a,15,100,Căn bậc hai số học của $49$ là $7$.
single,Diện tích hình tròn bán kính $r$ là:,$\\pi r^2$,$2\\pi r$,$\\pi r$,$\\frac{1}{2}\\pi r^2$,a,20,100,Công thức $S=\\pi r^2$.
single,Giá \\$10 giảm $20\\%$ thì còn bao nhiêu đô la?,\\$8,\\$12,\\$2,,a,20,100,Giảm $20\\%$ của 10 là 2 nên còn 8. Viết \\$ để in dấu đô la.
`;

/** File mẫu có BOM UTF-8 để Excel mở đúng tiếng Việt. */
export function sampleCsvBlob(): Blob {
  return new Blob(["\uFEFF" + SAMPLE_CSV.replace(/\n/g, "\r\n")], { type: "text/csv;charset=utf-8" });
}

// ---------- Xuất đề ra cùng định dạng CSV với file mẫu (dùng khi mở đề từ kho để sửa tiếp) ----------

export const csvCell = (v: string) => (/[",;\t\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function questionsToCsv(questions: QuizQuestion[]): string {
  const rows = [["type", "prompt", "a", "b", "c", "d", "correct", "time", "points", "explanation"]];
  for (const q of questions) {
    const opts = ["a", "b", "c", "d"].map((id) => q.options.find((o) => o.id === id)?.text ?? "");
    rows.push([q.type, q.prompt, ...opts, q.correct.join("|"), q.timeLimitSec === null ? "không giới hạn" : String(q.timeLimitSec), String(q.points), q.explanation ?? ""]);
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

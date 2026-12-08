// Đọc nhiều câu hỏi dán từ Word/PDF/Zalo… (văn bản thường) thành các câu chưa kiểm tra giá trị.
// Hiểu: "Câu 1." / "1)" / "Question 1:", phương án "A." "B)" (cũng khi nhiều phương án trên một dòng), đáp án "Đáp án: B" hoặc "Đáp án: A, C",
// phương án đánh dấu đúng bằng * ✓ ✔ hoặc "(đúng)", "Giải thích: …", đề bài nhiều dòng, và đề không đánh số (cách nhau bằng dòng trống).

export interface ParsedQuestion {
  prompt: string;
  options: string[]; // theo thứ tự A, B, C… (có thể nhiều hơn 4: người dùng sẽ được báo)
  correct: number[]; // chỉ số trong options
  explanation: string;
  notes: string[]; // điều cần người dùng xem lại (thiếu đáp án, quá 4 phương án…)
}

const Q_KEYWORD = /^\s*(?:câu(?:\s*hỏi)?|cau(?:\s*hoi)?|question|bài|bai|q)\s*\.?\s*(\d{1,3})\s*[.:)\]\-–—]?\s*(.*)$/iu;
const Q_BARE = /^\s*(\d{1,3})\s*[.)]\s+(.+)$/u;
const ANSWER = /^\s*(?:đáp\s*án(?:\s*đúng)?|dap\s*an(?:\s*dung)?|đ\s*\/\s*a|đa|answers?|ans|key)\s*[:：=\-–]\s*(.*)$/iu;
const EXPLAIN = /^\s*(?:giải\s*thích|giai\s*thich|lời\s*giải|loi\s*giai|hướng\s*dẫn|explanation|ghi\s*chú)\s*[:：]\s*(.*)$/iu;
const MARK_LEAD = /^[*✓✔☑√]\s*/u;
const MARK_TAIL = /\s*(?:\((?:đúng|dung|correct|đ|✓)\)|\[(?:đúng|dung|correct|x)\]|[✓✔√]|\*)\s*$/iu;
const LETTER = "ABCDEFGH";

function clean(raw: string): string {
  return raw
    .replace(/[​-‍﻿]/g, "")
    .replace(/ /g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[\t ]+$/gm, "");
}

/** Cắt "A. x  B. y  C. z" thành các phương án nếu dòng bắt đầu bằng đúng chữ cái mong đợi; trả về null nếu dòng không phải phương án. */
function splitOptions(line: string, expect: number): { letter: number; text: string; marked: boolean }[] | null {
  // Dấu đánh dấu đúng (nếu có) đứng ngay trước chữ cái: "*B." hoặc "✓ B)"
  const re = /(^|\s)([*✓✔☑√]?\s*)\(?([A-Ha-h])[.)]\s*(?=\S)/gu;
  const hits: { idx: number; len: number; letter: number; marked: boolean }[] = [];
  let want = expect, m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    const letter = LETTER.indexOf(m[3].toUpperCase());
    const start = m.index + m[1].length;
    if (hits.length === 0) {
      if (line.slice(0, start).trim() !== "" || letter !== want) return null; // dòng phải mở đầu bằng phương án mong đợi
    } else if (letter !== want) continue;
    hits.push({ idx: start, len: m[0].length - m[1].length, letter, marked: /[*✓✔☑√]/u.test(m[2]) });
    want = letter + 1;
  }
  if (!hits.length) return null;
  return hits.map((h, i) => {
    let text = line.slice(h.idx + h.len, i + 1 < hits.length ? hits[i + 1].idx : undefined).trim();
    let marked = h.marked;
    if (MARK_TAIL.test(text)) { text = text.replace(MARK_TAIL, "").trim(); marked = true; }
    return { letter: h.letter, text, marked };
  });
}

function answerLetters(s: string): number[] {
  const out: number[] = [];
  // chỉ lấy các chữ cái ở đầu: "B", "A, C", "A và C", "A|C", "B. Hà Nội"
  for (const tok of s.trim().replace(/[.)]+(?=\s|$)/g, " ").split(/\s+(?:và|and)\s+|[\s,;|&/]+/iu)) {
    if (!tok) continue;
    if (!/^[A-Ha-h]$/.test(tok)) break;
    const i = LETTER.indexOf(tok.toUpperCase());
    if (!out.includes(i)) out.push(i);
  }
  return out;
}

export function parseWordText(raw: string): { questions: ParsedQuestion[]; warnings: string[] } {
  const lines = clean(raw).split("\n");
  const warnings: string[] = [];
  const qs: ParsedQuestion[] = [];
  const numbered = lines.some((l) => Q_KEYWORD.test(l) && !/^\s*q\s*$/i.test(l));

  let cur: ParsedQuestion | null = null;
  let mode: "prompt" | "option" | "explain" = "prompt";
  let lastNum = 0;
  let sawBlank = false;
  let skipped = 0;
  let preamble = 0;

  const finish = () => {
    if (!cur) return;
    cur.prompt = cur.prompt.trim();
    cur.explanation = cur.explanation.trim();
    if (cur.options.length === 0) { skipped++; }
    else {
      if (cur.options.length > 4) { cur.notes.push(`có ${cur.options.length} phương án, chỉ giữ 4 phương án đầu (A-D)`); }
      if (cur.correct.length === 0) cur.notes.push("chưa thấy đáp án đúng");
      if (cur.correct.some((i) => i >= 4)) cur.notes.push("đáp án đúng nằm ngoài A-D");
      qs.push(cur);
    }
    cur = null;
  };
  const start = (prompt: string) => { finish(); cur = { prompt, options: [], correct: [], explanation: "", notes: [] }; mode = "prompt"; };

  for (const line of lines) {
    const t = line.trim();
    if (!t) { sawBlank = true; continue; }
    const body = t.replace(/^[•·▪●○◦■□►➢➤\-–—]\s+(?=[*✓✔☑√]?\s*\(?[A-Ha-h][.)])/u, ""); // gạch đầu dòng trước phương án

    // 1) Bắt đầu câu mới
    const k = Q_KEYWORD.exec(t);
    let qStart: string | null = null;
    if (k && !(cur && mode !== "prompt" && /^q$/i.test(t))) { qStart = k[2]; lastNum = +k[1]; }
    else if (!numbered) {
      const b = Q_BARE.exec(t);
      if (b && (+b[1] === lastNum + 1 || (!cur && +b[1] === 1))) { qStart = b[2]; lastNum = +b[1]; }
    }
    if (qStart === null && !numbered && cur && sawBlank && mode === "option" && (cur as ParsedQuestion).options.length >= 2
      && !ANSWER.test(t) && !EXPLAIN.test(t) && !splitOptions(body, (cur as ParsedQuestion).options.length)) {
      qStart = t; // đề không đánh số: dòng chữ mới sau dòng trống, khi câu trước đã có phương án
    }
    if (qStart !== null) {
      start(qStart.trim()); sawBlank = false; continue;
    }

    if (!cur) {
      if (!numbered) { start(t); sawBlank = false; continue; } // đề không đánh số: dòng đầu tiên là đề bài
      preamble++; continue; // tiêu đề đề thi… trước câu 1
    }
    const c = cur as ParsedQuestion;

    // 2) Đáp án, giải thích
    const a = ANSWER.exec(t);
    if (a) { for (const i of answerLetters(a[1])) if (!c.correct.includes(i)) c.correct.push(i); mode = "option"; sawBlank = false; continue; }
    const e = EXPLAIN.exec(t);
    if (e) { c.explanation = e[1]; mode = "explain"; sawBlank = false; continue; }

    // 3) Phương án (một hoặc nhiều trên một dòng)
    if (mode !== "explain") {
      const opts = splitOptions(body, c.options.length);
      if (opts) {
        for (const o of opts) { c.options.push(o.text); if (o.marked) c.correct.push(o.letter); }
        mode = "option"; sawBlank = false; continue;
      }
    }

    // 4) Dòng nối tiếp
    if (mode === "explain") c.explanation += (c.explanation ? "\n" : "") + t;
    else if (mode === "option" && c.options.length) c.options[c.options.length - 1] += " " + t;
    else c.prompt += (c.prompt ? "\n" : "") + t;
    sawBlank = false;
  }
  finish();

  if (preamble) warnings.push(`Bỏ qua ${preamble} dòng đứng trước câu đầu tiên (tiêu đề, hướng dẫn…).`);
  if (skipped) warnings.push(`Bỏ qua ${skipped} đoạn không có phương án A, B.`);
  for (const q of qs) q.correct.sort((x, y) => x - y);
  return { questions: qs, warnings };
}

const OPTION_LINE = /^\s*[*✓✔☑√]?\s*\(?[A-Ha-h][.)]/u;
const EMPHASIS_STYLE = /font-weight\s*:\s*(?:bold|bolder|[6-9]00)|text-decoration[^;"]*underline|(?:^|[;\s])color\s*:\s*(?:red|#f00\b|#ff0000|#c00000|#e00\b|rgb\(\s*(?:2[0-5]\d|1[89]\d)\s*,\s*[0-5]?\d\s*,\s*[0-5]?\d\s*\))/iu;

/**
 * Dán từ Word/Google Docs: người soạn thường tô đậm, gạch chân hoặc tô đỏ phương án đúng. Văn bản thường làm mất dấu này,
 * nên đọc bản HTML của clipboard và đặt dấu * trước các dòng phương án được nhấn mạnh. Trả về null nếu không thấy dấu hiệu nào
 * (hoặc mọi phương án đều được nhấn mạnh, tức chỉ là kiểu chữ chung) để dùng văn bản thường.
 */
export function htmlToMarkedText(html: string): string | null {
  if (typeof DOMParser === "undefined" || !html) return null;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const BLOCK = "p, li, div, h1, h2, h3, h4, h5, h6, tr";
  const leaves = [...doc.body.querySelectorAll<HTMLElement>(BLOCK)].filter((e) => !e.querySelector(BLOCK));
  if (!leaves.length) return null;
  let options = 0, marked = 0;
  const lines = leaves.map((el) => {
    const text = (el.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
    if (!text) return "";
    if (!OPTION_LINE.test(text)) return text;
    options++;
    // phần chữ nằm trong phần tử được nhấn mạnh (b, strong, u hoặc kiểu đậm/gạch chân/đỏ)
    const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let all = 0, emph = 0, n: Node | null;
    let skip = (/^\(?[A-Ha-h][.)]/.exec(text)?.[0] ?? "").length; // nhãn "A." ở đầu không tính: thường không tô đậm cùng nội dung
    while ((n = walker.nextNode())) {
      let len = (n.textContent ?? "").replace(/\s+/g, "").length;
      const cut = Math.min(skip, len); skip -= cut; len -= cut;
      if (!len) continue;
      all += len;
      for (let p: Element | null = n.parentElement; p; p = p.parentElement) {
        if (/^(B|STRONG|U)$/.test(p.tagName) || EMPHASIS_STYLE.test(p.getAttribute("style") ?? "")) { emph += len; break; }
        if (p === el) break;
      }
    }
    // bỏ qua nhãn "A." ở đầu: chỉ cần phần lớn nội dung được nhấn mạnh
    if (all > 0 && emph / all >= 0.8) { marked++; return "*" + text; }
    return text;
  });
  if (marked === 0 || marked === options) return null;
  return lines.join("\n");
}

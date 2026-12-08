import type { PublicQuestion } from "./ui";

const SYMBOLS: Record<string, string> = {
  cdot: " nhân ", times: " nhân ", div: " chia ", pm: " cộng trừ ", le: " nhỏ hơn hoặc bằng ", leq: " nhỏ hơn hoặc bằng ", ge: " lớn hơn hoặc bằng ", geq: " lớn hơn hoặc bằng ",
  neq: " khác ", ne: " khác ", approx: " xấp xỉ ", infty: " vô cực ", pi: " pi ", alpha: " anpha ", beta: " bê ta ", gamma: " ga ma ", delta: " đen ta ", theta: " tê ta ", lambda: " lăm đa ", mu: " muy ", sigma: " xích ma ", omega: " ô mê ga ",
  sum: " tổng ", int: " tích phân ", lim: " giới hạn ", to: " tiến tới ", rightarrow: " suy ra ", Rightarrow: " suy ra ", leftrightarrow: " tương đương ", in: " thuộc ", cup: " hợp ", cap: " giao ", sin: " sin ", cos: " cos ", tan: " tan ", log: " log ", ln: " lốc tự nhiên ",
};

/**
 * Văn bản đọc được: chuyển công thức toán $…$ (LaTeX) thành lời để trình đọc màn hình không đọc "backslash frac".
 * Chỉ xử lý các dạng thường gặp trong đề (phân số, căn, mũ, chỉ số dưới, ký hiệu); dạng lạ thì bỏ ký tự điều khiển và giữ nội dung.
 */
export function plain(t: string): string {
  const tex = (m: string): string => {
    let x = m;
    for (let i = 0; i < 4; i++) {
      x = x
        .replace(/\\d?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, " $1 phần $2 ")
        .replace(/\\sqrt\s*\[([^\]]*)\]\s*\{([^{}]*)\}/g, " căn bậc $1 của $2 ")
        .replace(/\\sqrt\s*\{([^{}]*)\}/g, " căn $1 ")
        .replace(/\\sqrt\s*(\w)/g, " căn $1 ")
        .replace(/\^\s*\{?\s*2\s*\}?/g, " bình phương ")
        .replace(/\^\s*\{?\s*3\s*\}?/g, " lập phương ")
        .replace(/\^\s*\{([^{}]*)\}/g, " mũ $1 ")
        .replace(/\^\s*(\w)/g, " mũ $1 ")
        .replace(/_\s*\{([^{}]*)\}/g, " chỉ số $1 ")
        .replace(/_\s*(\w)/g, " chỉ số $1 ");
    }
    return x
      .replace(/\\([A-Za-z]+)/g, (_, c: string) => SYMBOLS[c] ?? ` ${c} `)
      .replace(/[{}\\]/g, " ")
      .replace(/\+/g, " cộng ").replace(/=/g, " bằng ").replace(/</g, " nhỏ hơn ").replace(/>/g, " lớn hơn ");
  };
  return t.replace(/\$\$([^$]+)\$\$|\$([^$]+)\$/g, (_, a: string | undefined, b: string | undefined) => tex(a ?? b ?? "")).replace(/\$+/g, "").replace(/\s+/g, " ").trim();
}

const L = "ABCDEFGH";

/** Câu đọc lên khi sang câu mới: số câu, thời gian, đề bài, các phương án. */
export function questionIntro(q: PublicQuestion): string {
  const lim = q.timeLimitSec === null ? "Không giới hạn thời gian." : `Thời gian ${q.timeLimitSec} giây.`;
  const kind = q.qtype === "multi" ? " Chọn tất cả đáp án đúng." : "";
  const opts = q.options.map((o, i) => `Phương án ${L[i] ?? i + 1}: ${plain(o.text)}.`).join(" ");
  return `Câu ${q.pos + 1} trên ${q.total}.${kind} ${lim} ${plain(q.prompt)} ${opts}`.trim();
}


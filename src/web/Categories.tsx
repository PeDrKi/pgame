import type { QuizRow } from "./Library";
import { fold } from "../shared/text";

/** Lọc: null = tất cả, "" = chưa phân loại, còn lại = tên danh mục. */
export type CatFilter = string | null;

export const catLabel = (c: string) => c || "Chưa phân loại";
const cmp = (a: string, b: string) => a.localeCompare(b, "vi");

/** Danh sách danh mục đang có (không gồm rỗng), xếp theo bảng chữ cái. */
export function categoriesOf(rows: QuizRow[]): string[] {
  return [...new Set(rows.map((r) => r.category).filter(Boolean))].sort(cmp);
}

/** Gom đề theo danh mục; "Chưa phân loại" xếp cuối. */
export function groupRows(rows: QuizRow[]): { name: string; rows: QuizRow[] }[] {
  const m = new Map<string, QuizRow[]>();
  for (const r of rows) m.set(r.category, [...(m.get(r.category) ?? []), r]);
  return [...m.entries()]
    .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : cmp(a, b)))
    .map(([name, rs]) => ({ name, rows: rs }));
}

/** Hàng chip lọc theo danh mục. Chỉ hiện khi đã có ít nhất một danh mục. */
export function CategoryBar({ rows, value, onChange }: { rows: QuizRow[]; value: CatFilter; onChange: (v: CatFilter) => void }) {
  const cats = categoriesOf(rows);
  if (cats.length === 0) return null;
  const uncat = rows.filter((r) => !r.category).length;
  const chip = (v: CatFilter, label: string, n: number) => (
    <button key={String(v)} className={value === v ? "catchip on" : "catchip"} aria-pressed={value === v} onClick={() => onChange(v)}>
      {label} <span className="catn">{n}</span>
    </button>
  );
  return (
    <div className="catbar" role="group" aria-label="Danh mục">
      {chip(null, "Tất cả", rows.length)}
      {cats.map((c) => chip(c, c, rows.filter((r) => r.category === c).length))}
      {uncat > 0 ? chip("", "Chưa phân loại", uncat) : null}
    </div>
  );
}

/** Khóa so sánh thẻ: không phân biệt hoa thường và dấu ("Khó" = "kho"). */
export const tagKey = fold;

/** Các thẻ đang có (mỗi thẻ một lần, giữ cách viết đầu tiên gặp), kèm số đề, nhiều đề nhất trước. */
export function tagsOf(rows: QuizRow[]): { key: string; label: string; n: number }[] {
  const m = new Map<string, { key: string; label: string; n: number }>();
  for (const r of rows) for (const t of r.tags) {
    const k = tagKey(t);
    const cur = m.get(k);
    if (cur) cur.n++; else m.set(k, { key: k, label: t, n: 1 });
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, "vi"));
}

/** Hàng chip lọc theo thẻ (chọn nhiều thẻ thì đề phải có đủ các thẻ đó). Chỉ hiện khi có ít nhất một thẻ. */
export function TagBar({ rows, selected, onToggle, onClear }: { rows: QuizRow[]; selected: string[]; onToggle: (key: string) => void; onClear: () => void }) {
  const tags = tagsOf(rows);
  if (tags.length === 0) return null;
  return (
    <div className="catbar tagbar" role="group" aria-label="Thẻ">
      <span className="muted small">Thẻ:</span>
      {tags.map((t) => (
        <button key={t.key} className={selected.includes(t.key) ? "catchip on" : "catchip"} aria-pressed={selected.includes(t.key)} onClick={() => onToggle(t.key)}>
          # {t.label} <span className="catn">{t.n}</span>
        </button>
      ))}
      {selected.length ? <button className="btn sm ghost" onClick={onClear}>Bỏ lọc thẻ</button> : null}
    </div>
  );
}

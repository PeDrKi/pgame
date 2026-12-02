import type { QuizRow } from "./Library";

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

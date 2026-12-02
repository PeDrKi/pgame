import { useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { CategoryBar, catLabel, categoriesOf, groupRows, type CatFilter } from "./Categories";
import { DropZone } from "./DropZone";
import { Editor, blankEditor, isDirty, snapshot, type EditorState } from "./Editor";
import { readQuizFile, titleFromFileName } from "./fileRead";
import { Icon } from "./icons";
import { importQuiz, questionsToCsv, type QuizQuestion } from "./quizImport";

export interface QuizRow { id: string; title: string; category: string; question_count: number; updated_at: number }

export const fmtDate = (t: number) => new Date(t).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });

/** Tải danh sách đề trong kho (dùng chung cho tab Kho bộ đề và chọn đề ở tab Tạo phòng). */
export function useQuizList(hostKey: string) {
  const [rows, setRows] = useState<QuizRow[] | null>(null);
  const [err, setErr] = useState("");
  const load = () => {
    setErr("");
    api<{ quizzes: QuizRow[] }>("/api/quizzes", hostKey).then((r) => setRows(r.quizzes.map((q) => ({ ...q, category: q.category ?? "" }))), (e) => { setRows([]); setErr(e.message); });
  };
  useEffect(load, [hostKey]);
  return { rows, err, setErr, load };
}

export async function fetchQuiz(hostKey: string, id: string) {
  const q = await api<{ id: string; title: string; category?: string; questions: QuizQuestion[] }>(`/api/quizzes/${id}`, hostKey);
  return { id: q.id, title: q.title, category: q.category ?? "", text: questionsToCsv(q.questions) };
}

interface Props {
  hostKey: string;
  editor: EditorState | null;
  setEditor: (e: EditorState | null) => void;
  onCreateRoom: (d: { id: string | null; title: string; text: string }) => void;
}

interface ImportLine { name: string; ok: boolean; msg: string }
const NEW_CAT = "\u0001new";

/** Kho bộ đề: đề chia theo danh mục (môn học); kéo thả file để thêm đề; tạo phòng, sửa, xóa, chuyển danh mục. */
export function Library({ hostKey, editor, setEditor, onCreateRoom }: Props) {
  const { rows, err, setErr, load } = useQuizList(hostKey);
  const [busy, setBusy] = useState("");
  const [q, setQ] = useState("");
  const [catSel, setCat] = useState<CatFilter>(null);
  const [log, setLog] = useState<ImportLine[] | null>(null);
  const [importing, setImporting] = useState(false);

  const cats = useMemo(() => categoriesOf(rows ?? []), [rows]);
  // danh mục đang chọn không còn đề nào (đã đổi tên / bỏ) thì coi như "Tất cả"; suy ra từ dữ liệu nên không bị mất lựa chọn khi đang tải lại
  const cat: CatFilter = catSel !== null && catSel !== "" && rows && rows.length > 0 && !cats.includes(catSel) ? null : catSel;

  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => (cat === null || r.category === cat) && (!k || r.title.toLowerCase().includes(k)));
  }, [rows, q, cat]);
  const groups = useMemo(() => groupRows(shown), [shown]);

  if (editor) {
    const close = () => {
      if (isDirty(editor) && !confirm("Thoát và bỏ các thay đổi chưa lưu?")) return;
      setEditor(null);
      load();
    };
    return <Editor hostKey={hostKey} categories={cats} state={editor} setState={setEditor} onClose={close} onCreateRoom={(d) => { setEditor(null); onCreateRoom(d); }} />;
  }

  const newEditor = () => setEditor(blankEditor(typeof cat === "string" ? cat : ""));

  /** Kéo thả: 1 file mở ra soạn để xem lại; nhiều file thì lưu thẳng các file hợp lệ. */
  async function dropFiles(files: File[]) {
    setErr(""); setLog(null);
    const defCat = typeof cat === "string" ? cat : "";
    if (files.length === 1) {
      try {
        const text = await readQuizFile(files[0]);
        setEditor({ id: null, title: titleFromFileName(files[0].name), category: defCat, text, fileName: files[0].name, base: snapshot("", "", defCat) });
      } catch (e) { setErr((e as Error).message); }
      return;
    }
    setImporting(true);
    const out: ImportLine[] = [];
    for (const f of files) {
      try {
        const rep = importQuiz(await readQuizFile(f));
        if (rep.errors.length || rep.questions.length === 0) {
          out.push({ name: f.name, ok: false, msg: rep.errors[0] ?? "Không có câu hỏi nào" + (rep.errors.length > 1 ? ` (và ${rep.errors.length - 1} lỗi khác)` : "") });
        } else {
          await api("/api/quizzes", hostKey, { method: "POST", body: { title: titleFromFileName(f.name) || "Đề không tên", category: defCat, questions: rep.questions } });
          out.push({ name: f.name, ok: true, msg: `${rep.questions.length} câu` });
        }
      } catch (e) {
        out.push({ name: f.name, ok: false, msg: (e as Error).message });
      }
    }
    setLog(out); setImporting(false); load();
  }

  async function edit(r: QuizRow) {
    setBusy(r.id); setErr("");
    try {
      const d = await fetchQuiz(hostKey, r.id);
      setEditor({ id: d.id, title: d.title, category: d.category, text: d.text, fileName: "", base: snapshot(d.title, d.text, d.category) });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  async function use(r: QuizRow) {
    setBusy(r.id); setErr("");
    try { onCreateRoom(await fetchQuiz(hostKey, r.id)); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  async function del(r: QuizRow) {
    if (!confirm(`Xóa đề "${r.title}" khỏi kho? Báo cáo các buổi đã chơi vẫn được giữ.`)) return;
    setBusy(r.id); setErr("");
    try { await api(`/api/quizzes/${r.id}`, hostKey, { method: "DELETE" }); load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  async function move(r: QuizRow, value: string) {
    let to = value;
    if (value === NEW_CAT) {
      const n = prompt("Tên danh mục mới (ví dụ: Toán, Tiếng Anh):")?.trim().replace(/\s+/g, " ").slice(0, 40);
      if (!n) return;
      to = n;
    }
    if (to === r.category) return;
    setBusy(r.id); setErr("");
    try { await api(`/api/quizzes/${r.id}`, hostKey, { method: "PATCH", body: { category: to } }); load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  async function renameCat(from: string) {
    const to = prompt(`Đổi tên danh mục "${from}" thành:`, from)?.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!to || to === from) return;
    try { await api("/api/categories/rename", hostKey, { method: "POST", body: { from, to } }); setCat(to); load(); } catch (e) { setErr((e as Error).message); }
  }
  async function dropCat(from: string) {
    if (!confirm(`Bỏ danh mục "${from}"? Các đề trong đó không bị xóa, chỉ chuyển về "Chưa phân loại".`)) return;
    try { await api("/api/categories/rename", hostKey, { method: "POST", body: { from, to: "" } }); setCat(null); load(); } catch (e) { setErr((e as Error).message); }
  }

  const item = (r: QuizRow) => (
    <li key={r.id} className="qitem">
      <div className="qitem-main">
        <div className="qitem-title">{r.title}</div>
        <div className="chips">
          {r.category && cat === null ? <span className="chip catlabel">{r.category}</span> : null}
          <span className="chip"><Icon name="file" size={14} /> {r.question_count} câu</span>
          <span className="chip muted"><Icon name="clock" size={14} /> {fmtDate(r.updated_at)}</span>
        </div>
      </div>
      <div className="qitem-actions">
        <button className="btn sm primary" disabled={busy === r.id} onClick={() => use(r)}><Icon name="play" size={16} /> Tạo phòng</button>
        <button className="btn sm" disabled={busy === r.id} onClick={() => edit(r)}><Icon name="edit" size={16} /> Sửa</button>
        <select className="movesel" aria-label={`Danh mục của ${r.title}`} title="Chuyển danh mục" disabled={busy === r.id} value={r.category} onChange={(e) => void move(r, e.target.value)}>
          <option value="">Chưa phân loại</option>
          {cats.map((c) => <option key={c} value={c}>{c}</option>)}
          <option value={NEW_CAT}>＋ Danh mục mới…</option>
        </select>
        <button className="btn sm ghost danger" disabled={busy === r.id} onClick={() => del(r)} aria-label={`Xóa đề ${r.title}`} title="Xóa"><Icon name="trash" size={16} /></button>
      </div>
    </li>
  );

  return (
    <>
      <div className="phead">
        <div>
          <h1>Kho bộ đề</h1>
          <p className="muted">Đề đã lưu, chia theo danh mục (môn học). Kéo thả file vào để thêm đề.</p>
        </div>
        <button className="btn primary" onClick={newEditor}><Icon name="plus" size={18} /> Soạn đề mới</button>
      </div>

      <DropZone multiple compact onFiles={(f) => void dropFiles(f)}>
        {importing ? "Đang nhập đề…" : `1 file: mở ra để xem lại. Nhiều file: lưu luôn mọi file hợp lệ${typeof cat === "string" ? ` vào "${catLabel(cat)}"` : ""}.`}
      </DropZone>

      {log ? (
        <section className="panel" aria-live="polite">
          <div className="panel-head"><h2>Kết quả nhập {log.length} file</h2><button className="btn sm ghost" onClick={() => setLog(null)}>Đóng</button></div>
          <ul className="implog">
            {log.map((l, i) => <li key={i} className={l.ok ? "ok" : "bad"}><strong>{l.ok ? "✓" : "✗"} {l.name}</strong> <span className="muted">{l.msg}</span></li>)}
          </ul>
        </section>
      ) : null}

      {rows ? <CategoryBar rows={rows} value={cat} onChange={setCat} /> : null}

      {typeof cat === "string" && cat !== "" ? (
        <div className="row catmanage">
          <span className="muted">Danh mục <strong>{cat}</strong></span>
          <button className="btn sm ghost" onClick={() => void renameCat(cat)}><Icon name="edit" size={16} /> Đổi tên</button>
          <button className="btn sm ghost danger" onClick={() => void dropCat(cat)}><Icon name="trash" size={16} /> Bỏ danh mục</button>
        </div>
      ) : null}

      {rows && rows.length > 4 ? (
        <label className="search">
          <Icon name="search" size={18} />
          <input type="search" placeholder="Tìm theo tên đề…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm đề" />
        </label>
      ) : null}

      {err ? <p className="error" role="alert">{err}</p> : null}
      {rows === null ? <div className="skeleton" aria-busy="true">Đang tải…</div> : null}
      {rows && rows.length === 0 && !err ? (
        <div className="empty">
          <div className="empty-icon"><Icon name="book" size={32} /></div>
          <h2>Chưa có đề nào trong kho</h2>
          <p className="muted">Kéo thả file Excel/CSV vào khung ở trên, hoặc bấm "Soạn đề mới". Lần sau chỉ cần chọn đề và tạo phòng.</p>
        </div>
      ) : null}
      {rows && rows.length > 0 && shown.length === 0 ? <p className="muted">Không có đề nào khớp.</p> : null}

      {cat === null && cats.length > 0 ? (
        groups.map((g) => (
          <section key={g.name} className="group">
            <h2 className="group-title">{catLabel(g.name)} <span className="catn">{g.rows.length}</span></h2>
            <ul className="cards">{g.rows.map(item)}</ul>
          </section>
        ))
      ) : (
        <ul className="cards">{shown.map(item)}</ul>
      )}
    </>
  );
}

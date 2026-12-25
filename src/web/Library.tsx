import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import { CategoryBar, TagBar, catLabel, categoriesOf, groupRows, tagKey, tagsOf, type CatFilter } from "./Categories";
import { DropZone } from "./DropZone";
import { Editor, blankEditor, isDirty, snapshot, type EditorState } from "./Editor";
import { readQuizFile, titleFromFileName } from "./fileRead";
import { Icon } from "./icons";
import { SAMPLE_CSV, importQuiz, parseTable, questionsToCsv, type QuizQuestion } from "./quizImport";
import { cleanTags, fold } from "../shared/text";
import { useHotkeys } from "./hotkeys";
import { DeckStats } from "./DeckStats";
import { Preview } from "./Preview";
import { downloadBytes } from "./download";
import { buildXlsx, XLSX_MIME } from "../shared/xlsxWrite";

export interface QuizRow { id: string; title: string; category: string; tags: string[]; question_count: number; updated_at: number; deleted_at?: number | null; plays: number; lastPlayed: number | null }

export const fmtDate = (t: number) => new Date(t).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
const TRASH_DAYS = 30;

interface RawRow { id: string; title: string; category?: string; tags?: string; question_count: number; updated_at: number; deleted_at?: number | null; nx?: number; plays?: number; last_played?: number | null }

let reindexing = false; // chỉ một vòng lập chỉ mục tìm kiếm tại một thời điểm (tab Tạo phòng và Kho cùng dùng useQuizList)

/** Tải danh sách đề trong kho (dùng chung cho tab Kho bộ đề và chọn đề ở tab Tạo phòng). `trash` là đề đã xóa còn trong thùng rác. */
export function useQuizList(hostKey: string) {
  const [all, setAll] = useState<QuizRow[] | null>(null);
  const [err, setErr] = useState("");
  const [indexed, setIndexed] = useState(0); // tăng mỗi khi lập xong chỉ mục tìm kiếm cho các đề cũ
  const load = () => {
    setErr("");
    api<{ quizzes: RawRow[] }>("/api/quizzes", hostKey).then(
      (r) => {
        setAll(r.quizzes.map((q) => ({ id: q.id, title: q.title, category: q.category ?? "", tags: parseTags(q.tags), question_count: q.question_count, updated_at: q.updated_at, deleted_at: q.deleted_at ?? null, plays: q.plays ?? 0, lastPlayed: q.last_played ?? null })));
        if (r.quizzes.some((q) => q.nx) && !reindexing) void reindex(hostKey).then((did) => did && setIndexed((n) => n + 1));
      },
      (e) => { setAll([]); setErr(e.message); },
    );
  };
  useEffect(load, [hostKey]);
  const rows = useMemo(() => (all ? all.filter((r) => !r.deleted_at) : null), [all]);
  const trash = useMemo(() => (all ?? []).filter((r) => r.deleted_at).sort((a, b) => (b.deleted_at ?? 0) - (a.deleted_at ?? 0)), [all]);
  return { rows, trash, err, setErr, load, indexed };
}

function parseTags(raw: unknown): string[] {
  try { return cleanTags(typeof raw === "string" ? JSON.parse(raw) : raw) ?? []; } catch { return []; }
}

/** Lập chỉ mục tìm kiếm cho các đề cũ (mỗi lần máy chủ làm một ít). Trả true nếu đã làm gì đó. */
async function reindex(hostKey: string): Promise<boolean> {
  reindexing = true;
  let did = false;
  try {
    for (let i = 0; i < 100; i++) {
      const r = await api<{ remaining: number }>("/api/quizzes/reindex", hostKey, { method: "POST", body: {} });
      did = true;
      if (!r.remaining) break;
    }
  } catch { /* lần mở kho sau sẽ thử lại */ } finally { reindexing = false; }
  return did;
}

export async function fetchQuizFull(hostKey: string, id: string) {
  const q = await api<{ id: string; title: string; category?: string; tags?: string[]; questions: QuizQuestion[] }>(`/api/quizzes/${id}`, hostKey);
  return { id: q.id, title: q.title, category: q.category ?? "", tags: q.tags ?? [], questions: q.questions };
}

export async function fetchQuiz(hostKey: string, id: string) {
  const q = await fetchQuizFull(hostKey, id);
  return { id: q.id, title: q.title, category: q.category, tags: q.tags, text: questionsToCsv(q.questions) };
}

function downloadText(name: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const safeName = (t: string) => t.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "de";
const today = () => new Date().toISOString().slice(0, 10);

interface Props {
  hostKey: string;
  editor: EditorState | null;
  setEditor: (e: EditorState | null) => void;
  onCreateRoom: (d: { id: string | null; title: string; text: string }) => void;
}

interface ImportLine { name: string; ok: boolean; msg: string }
const NEW_CAT = "\u0001new";

type Sort = "recent" | "name" | "count";

/** Menu "⋯" của từng đề: nhân bản, tải về, chuyển vào thùng rác. Bấm ra ngoài hoặc Esc để đóng. */
function MoreMenu({ label, disabled, children }: { label: string; disabled?: boolean; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", off);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="more" ref={box}>
      <button className="btn sm ghost" disabled={disabled} aria-haspopup="menu" aria-expanded={open} aria-label={label} title="Thêm" onClick={() => setOpen(!open)}>⋯</button>
      {open ? <div className="more-menu" role="menu">{children(() => setOpen(false))}</div> : null}
    </div>
  );
}

/** Kho bộ đề: chia theo danh mục (môn học) và thẻ; tìm cả trong nội dung; kéo thả file để thêm; sao lưu/khôi phục; thùng rác 30 ngày. */
export function Library({ hostKey, editor, setEditor, onCreateRoom }: Props) {
  const { rows, trash, err, setErr, load, indexed } = useQuizList(hostKey);
  const [busy, setBusy] = useState("");
  const [q, setQ] = useState("");
  const [catSel, setCat] = useState<CatFilter>(null);
  const [tagSel, setTagSel] = useState<string[]>([]);
  const [sort, setSort] = useState<Sort>("recent");
  const [hits, setHits] = useState<Set<string> | null>(null); // đề có chứa từ khóa trong nội dung (do máy chủ tìm)
  const [log, setLog] = useState<ImportLine[] | null>(null);
  const [importing, setImporting] = useState(false);
  const [view, setView] = useState<"list" | "trash">("list");
  const [undo, setUndo] = useState<{ id: string; title: string } | null>(null);
  const [backup, setBackup] = useState("");
  const [preview, setPreview] = useState<{ title: string; questions: QuizQuestion[] } | null>(null);
  const [statsFor, setStatsFor] = useState<{ id: string; title: string } | null>(null);
  const searchSeq = useRef(0);

  // "/" nhảy vào ô tìm; Shift+N soạn đề mới (chỉ khi đang xem danh sách, không phải thùng rác hay trình soạn)
  useHotkeys({
    "/": () => { const el = document.querySelector<HTMLInputElement>('.searchrow input[type="search"]'); if (!el) return false; el.focus(); el.select(); },
    "shift+n": () => { if (view !== "list") return false; setEditor(blankEditor(typeof catSel === "string" ? catSel : "")); },
  }, !editor);

  const cats = useMemo(() => categoriesOf(rows ?? []), [rows]);
  // danh mục đang chọn không còn đề nào (đã đổi tên / bỏ) thì coi như "Tất cả"; suy ra từ dữ liệu nên không bị mất lựa chọn khi đang tải lại
  const cat: CatFilter = catSel !== null && catSel !== "" && rows && rows.length > 0 && !cats.includes(catSel) ? null : catSel;
  const inCat = useMemo(() => (rows ?? []).filter((r) => cat === null || r.category === cat), [rows, cat]);
  const availTags = useMemo(() => tagsOf(inCat), [inCat]);
  const tagsOn = tagSel.filter((k) => availTags.some((t) => t.key === k));
  const allTagLabels = useMemo(() => tagsOf(rows ?? []).map((t) => t.label), [rows]);

  // Tìm trong nội dung: gọi máy chủ sau khi ngừng gõ 0,3 giây (từ 2 ký tự); không dấu, không phân biệt hoa thường
  useEffect(() => {
    const k = fold(q);
    const seq = ++searchSeq.current;
    if (k.length < 2) { setHits(null); return; }
    const t = setTimeout(() => {
      api<{ ids: string[] }>(`/api/quizzes/search?q=${encodeURIComponent(q.trim())}`, hostKey).then(
        (r) => { if (seq === searchSeq.current) setHits(new Set(r.ids)); },
        () => { if (seq === searchSeq.current) setHits(null); },
      );
    }, 300);
    return () => clearTimeout(t);
  }, [q, hostKey, indexed, rows]);

  const shown = useMemo(() => {
    const k = fold(q);
    const list = inCat.filter((r) => {
      if (tagsOn.length && !tagsOn.every((t) => r.tags.some((x) => tagKey(x) === t))) return false;
      if (!k) return true;
      return fold(r.title).includes(k) || (hits?.has(r.id) ?? false);
    });
    const byName = (a: QuizRow, b: QuizRow) => a.title.localeCompare(b.title, "vi");
    return [...list].sort(sort === "name" ? byName : sort === "count" ? (a, b) => b.question_count - a.question_count || byName(a, b) : (a, b) => b.updated_at - a.updated_at);
  }, [inCat, q, hits, tagsOn.join("|"), sort]);
  const groups = useMemo(() => groupRows(shown), [shown]);

  if (editor) {
    const close = () => {
      if (isDirty(editor) && !confirm("Thoát và bỏ các thay đổi chưa lưu?")) return;
      setEditor(null);
      load();
    };
    return <Editor hostKey={hostKey} categories={cats} allTags={allTagLabels} state={editor} setState={setEditor} onClose={close} onCreateRoom={(d) => { setEditor(null); onCreateRoom(d); }} />;
  }

  const newEditor = () => setEditor(blankEditor(typeof cat === "string" ? cat : ""));

  /** Nhập file sao lưu (.json do nút "Sao lưu cả kho" tạo ra): đề đã có (cùng tên, danh mục, số câu) thì bỏ qua. */
  async function restoreBackup(f: File, out: ImportLine[]) {
    let data: { format?: unknown; quizzes?: unknown };
    try { data = JSON.parse((await f.text()).replace(/^﻿/, "")); } catch { out.push({ name: f.name, ok: false, msg: "Không đọc được file JSON." }); return; }
    if (data.format !== "pgame-kho-de" || !Array.isArray(data.quizzes)) { out.push({ name: f.name, ok: false, msg: "Không phải file sao lưu kho đề của PGame." }); return; }
    const have = new Set((rows ?? []).map((r) => `${fold(r.title)}|${r.category}|${r.question_count}`));
    let added = 0, skipped = 0, bad = 0;
    for (const raw of data.quizzes as { title?: string; category?: string; tags?: unknown; questions?: unknown }[]) {
      const rep = importQuiz(JSON.stringify(raw.questions ?? []));
      if (rep.errors.length || rep.questions.length === 0) { bad++; continue; }
      const title = (raw.title ?? "Đề không tên").toString();
      const category = typeof raw.category === "string" ? raw.category : "";
      const key = `${fold(title)}|${category}|${rep.questions.length}`;
      if (have.has(key)) { skipped++; continue; }
      await api("/api/quizzes", hostKey, { method: "POST", body: { title, category, tags: raw.tags ?? [], questions: rep.questions } });
      have.add(key);
      added++;
    }
    out.push({ name: f.name, ok: added > 0 || bad === 0, msg: `đã khôi phục ${added} đề${skipped ? `, bỏ qua ${skipped} đề đã có` : ""}${bad ? `, ${bad} đề lỗi` : ""}` });
  }

  /** Kéo thả: 1 file mở ra soạn để xem lại; nhiều file thì lưu thẳng các file hợp lệ. File .json là bản sao lưu cả kho. */
  async function dropFiles(files: File[]) {
    setErr(""); setLog(null);
    const defCat = typeof cat === "string" ? cat : "";
    if (files.length === 1 && !/\.json$/i.test(files[0].name)) {
      try {
        const text = await readQuizFile(files[0]);
        setEditor({ id: null, title: titleFromFileName(files[0].name), category: defCat, tags: [], text, fileName: files[0].name, base: snapshot("", "", defCat) });
      } catch (e) { setErr((e as Error).message); }
      return;
    }
    setImporting(true);
    const out: ImportLine[] = [];
    for (const f of files) {
      try {
        if (/\.json$/i.test(f.name)) { await restoreBackup(f, out); continue; }
        const rep = importQuiz(await readQuizFile(f));
        if (rep.errors.length || rep.questions.length === 0) {
          out.push({ name: f.name, ok: false, msg: rep.errors[0] ?? "Không có câu hỏi nào" + (rep.errors.length > 1 ? ` (và ${rep.errors.length - 1} lỗi khác)` : "") });
        } else {
          const title = titleFromFileName(f.name) || "Đề không tên";
          const dup = (rows ?? []).some((r) => fold(r.title) === fold(title) && r.category === defCat && r.question_count === rep.questions.length);
          await api("/api/quizzes", hostKey, { method: "POST", body: { title, category: defCat, questions: rep.questions } });
          out.push({ name: f.name, ok: true, msg: `${rep.questions.length} câu${dup ? " (trùng tên và số câu với một đề đã có, hãy kiểm tra)" : ""}` });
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
      setEditor({ id: d.id, title: d.title, category: d.category, tags: d.tags, text: d.text, fileName: "", base: snapshot(d.title, d.text, d.category, d.tags) });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  async function use(r: QuizRow) {
    setBusy(r.id); setErr("");
    try { onCreateRoom(await fetchQuiz(hostKey, r.id)); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  async function previewIt(r: QuizRow) {
    setBusy(r.id); setErr("");
    try { const d = await fetchQuizFull(hostKey, r.id); setPreview({ title: d.title, questions: d.questions }); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  async function trashIt(r: QuizRow) {
    setBusy(r.id); setErr("");
    try { await api(`/api/quizzes/${r.id}`, hostKey, { method: "DELETE" }); setUndo({ id: r.id, title: r.title }); load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  async function restore(id: string) {
    setBusy(id); setErr("");
    try { await api(`/api/quizzes/${id}/restore`, hostKey, { method: "POST", body: {} }); setUndo(null); load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  async function purge(r: QuizRow) {
    if (!confirm(`Xóa vĩnh viễn đề "${r.title}"? Không khôi phục lại được. Báo cáo các buổi đã chơi vẫn được giữ.`)) return;
    setBusy(r.id); setErr("");
    try { await api(`/api/quizzes/${r.id}?purge=1`, hostKey, { method: "DELETE" }); load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  async function emptyTrash() {
    if (!confirm(`Xóa vĩnh viễn ${trash.length} đề trong thùng rác? Không khôi phục lại được.`)) return;
    setErr("");
    try { await api("/api/trash/empty", hostKey, { method: "POST", body: {} }); setView("list"); load(); } catch (e) { setErr((e as Error).message); }
  }
  async function duplicate(r: QuizRow) {
    setBusy(r.id); setErr("");
    try { await api(`/api/quizzes/${r.id}/copy`, hostKey, { method: "POST", body: {} }); load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  async function exportCsv(r: QuizRow) {
    setBusy(r.id); setErr("");
    try {
      const d = await fetchQuiz(hostKey, r.id);
      downloadText(`${safeName(d.title)}.csv`, "﻿" + d.text, "text/csv;charset=utf-8"); // BOM để Excel đọc đúng tiếng Việt
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  /** Đề ra file Excel đúng khuôn mẫu nhập đề (sheet đầu tiên): sửa trong Excel rồi kéo thả lại vào kho được. */
  async function exportXlsx(r: QuizRow) {
    setBusy(r.id); setErr("");
    try {
      const d = await fetchQuizFull(hostKey, r.id);
      downloadBytes(`${safeName(d.title)}.xlsx`, buildXlsx([{ name: "Đề thi", rows: parseTable(questionsToCsv(d.questions)), widths: [9, 60, 22, 22, 22, 22, 9, 8, 8, 40] }]), XLSX_MIME);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  /** Sao lưu cả kho: tải từng đề (3 đề một lúc) rồi gộp thành một file JSON. File này kéo thả lại vào kho để khôi phục. */
  async function backupAll() {
    const list = rows ?? [];
    if (!list.length || backup) return;
    setErr(""); setBackup(`0/${list.length}`);
    try {
      const out: { title: string; category: string; tags: string[]; questions: QuizQuestion[] }[] = new Array(list.length);
      let next = 0, done = 0;
      await Promise.all(Array.from({ length: Math.min(3, list.length) }, async () => {
        while (next < list.length) {
          const i = next++;
          const d = await fetchQuizFull(hostKey, list[i].id);
          out[i] = { title: d.title, category: d.category, tags: d.tags, questions: d.questions };
          setBackup(`${++done}/${list.length}`);
        }
      }));
      downloadText(`pgame-kho-de-${today()}.json`, JSON.stringify({ format: "pgame-kho-de", version: 1, exportedAt: new Date().toISOString(), quizzes: out }, null, 1), "application/json");
    } catch (e) { setErr((e as Error).message); } finally { setBackup(""); }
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
  const toggleTag = (k: string) => setTagSel(tagsOn.includes(k) ? tagsOn.filter((x) => x !== k) : [...tagsOn, k]);

  const item = (r: QuizRow) => {
    const k = fold(q);
    const byContent = k.length >= 2 && !fold(r.title).includes(k) && (hits?.has(r.id) ?? false);
    return (
      <li key={r.id} className="qitem">
        <div className="qitem-main">
          <div className="qitem-title">{r.title}</div>
          <div className="chips">
            {r.category && cat === null ? <span className="chip catlabel">{r.category}</span> : null}
            <span className="chip"><Icon name="file" size={14} /> {r.question_count} câu</span>
            <span className="chip muted"><Icon name="clock" size={14} /> {fmtDate(r.updated_at)}</span>
            {r.plays ? <button className="chip playchip" title="Xem thống kê của đề này" onClick={() => setStatsFor({ id: r.id, title: r.title })}><Icon name="stats" size={14} /> Đã chơi {r.plays} lần</button> : null}
            {r.tags.map((t) => <button key={t} className={tagsOn.includes(tagKey(t)) ? "chip tagchip on" : "chip tagchip"} title="Lọc theo thẻ này" onClick={() => toggleTag(tagKey(t))}># {t}</button>)}
            {byContent ? <span className="chip warnchip">khớp trong nội dung</span> : null}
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
          <MoreMenu label={`Thêm thao tác cho đề ${r.title}`} disabled={busy === r.id}>
            {(close) => (
              <>
                <button role="menuitem" onClick={() => { close(); void previewIt(r); }}>Chạy thử</button>
                <button role="menuitem" onClick={() => { close(); setStatsFor({ id: r.id, title: r.title }); }}>Thống kê</button>
                <button role="menuitem" onClick={() => { close(); void duplicate(r); }}>Nhân bản</button>
                <button role="menuitem" onClick={() => { close(); void exportXlsx(r); }}>Tải về (Excel)</button>
                <button role="menuitem" onClick={() => { close(); void exportCsv(r); }}>Tải về (CSV)</button>
                <button role="menuitem" className="danger" onClick={() => { close(); void trashIt(r); }}>Chuyển vào thùng rác</button>
              </>
            )}
          </MoreMenu>
        </div>
      </li>
    );
  };

  const trashItem = (r: QuizRow) => {
    const left = Math.max(0, Math.ceil(((r.deleted_at ?? 0) + TRASH_DAYS * 86400000 - Date.now()) / 86400000));
    return (
      <li key={r.id} className="qitem">
        <div className="qitem-main">
          <div className="qitem-title">{r.title}</div>
          <div className="chips">
            {r.category ? <span className="chip catlabel">{r.category}</span> : null}
            <span className="chip"><Icon name="file" size={14} /> {r.question_count} câu</span>
            <span className="chip muted">Đã xóa {fmtDate(r.deleted_at ?? 0)} · còn {left} ngày</span>
          </div>
        </div>
        <div className="qitem-actions">
          <button className="btn sm primary" disabled={busy === r.id} onClick={() => void restore(r.id)}>Khôi phục</button>
          <button className="btn sm ghost danger" disabled={busy === r.id} onClick={() => void purge(r)}><Icon name="trash" size={16} /> Xóa vĩnh viễn</button>
        </div>
      </li>
    );
  };

  if (view === "trash") {
    return (
      <>
        <div className="phead">
          <div>
            <h1>Thùng rác</h1>
            <p className="muted">Đề đã xóa được giữ {TRASH_DAYS} ngày rồi tự xóa hẳn. Khôi phục để đưa về kho.</p>
          </div>
          <div className="row">
            <button className="btn" onClick={() => setView("list")}><Icon name="back" size={16} /> Về kho bộ đề</button>
            {trash.length ? <button className="btn ghost danger" onClick={() => void emptyTrash()}><Icon name="trash" size={16} /> Dọn sạch</button> : null}
          </div>
        </div>
        {err ? <p className="error" role="alert">{err}</p> : null}
        {trash.length === 0 ? <div className="empty"><h2>Thùng rác trống</h2></div> : <ul className="cards">{trash.map(trashItem)}</ul>}
      </>
    );
  }

  return (
    <>
      {preview ? <Preview title={preview.title} questions={preview.questions} onClose={() => setPreview(null)} /> : null}
      {statsFor ? <DeckStats hostKey={hostKey} id={statsFor.id} title={statsFor.title} onClose={() => setStatsFor(null)} /> : null}
      <div className="phead">
        <div>
          <h1>Kho bộ đề</h1>
          <p className="muted">Đề đã lưu, chia theo danh mục (môn học) và thẻ. Kéo thả file vào để thêm đề.</p>
        </div>
        <div className="row">
          <button className="btn" disabled={!rows?.length || !!backup} onClick={() => void backupAll()} title="Tải toàn bộ đề trong kho về một file JSON để lưu giữ; kéo file đó thả lại vào kho để khôi phục"><Icon name="download" size={16} /> {backup ? `Đang tải ${backup}…` : "Sao lưu cả kho"}</button>
          {trash.length ? <button className="btn" onClick={() => setView("trash")}><Icon name="trash" size={16} /> Thùng rác ({trash.length})</button> : null}
          <button className="btn primary" onClick={newEditor}><Icon name="plus" size={18} /> Soạn đề mới</button>
        </div>
      </div>

      <DropZone multiple compact onFiles={(f) => void dropFiles(f)}>
        {importing ? "Đang nhập đề…" : `1 file: mở ra để xem lại. Nhiều file: lưu luôn mọi file hợp lệ${typeof cat === "string" ? ` vào "${catLabel(cat)}"` : ""}. File sao lưu .json: khôi phục cả kho.`}
      </DropZone>
      <div className="row" style={{ gap: 8, margin: "8px 0 0", alignItems: "center", flexWrap: "wrap" }}>
        <span className="muted small">Chưa có file? Tải mẫu rồi điền câu hỏi:</span>
        <a className="btn sm" href="/mau-de-thi.xlsx" download="mau-de-thi.xlsx"><Icon name="download" size={16} /> Mẫu Excel</a>
        <a className="btn sm" href={`data:text/csv;charset=utf-8,%EF%BB%BF${encodeURIComponent(SAMPLE_CSV.replace(/\n/g, "\r\n"))}`} download="mau-de-thi.csv"><Icon name="download" size={16} /> Mẫu CSV</a>
      </div>

      {undo ? (
        <div className="undobar" role="status">
          <span>Đã chuyển "<strong>{undo.title}</strong>" vào thùng rác.</span>
          <button className="btn sm" onClick={() => void restore(undo.id)}>Hoàn tác</button>
          <button className="btn sm ghost" aria-label="Đóng" onClick={() => setUndo(null)}>×</button>
        </div>
      ) : null}

      {log ? (
        <section className="panel" aria-live="polite">
          <div className="panel-head"><h2>Kết quả nhập {log.length} file</h2><button className="btn sm ghost" onClick={() => setLog(null)}>Đóng</button></div>
          <ul className="implog">
            {log.map((l, i) => <li key={i} className={l.ok ? "ok" : "bad"}><strong>{l.ok ? "✓" : "✗"} {l.name}</strong> <span className="muted">{l.msg}</span></li>)}
          </ul>
        </section>
      ) : null}

      {rows ? <CategoryBar rows={rows} value={cat} onChange={setCat} /> : null}
      {rows ? <TagBar rows={inCat} selected={tagsOn} onToggle={toggleTag} onClear={() => setTagSel([])} /> : null}

      {typeof cat === "string" && cat !== "" ? (
        <div className="row catmanage">
          <span className="muted">Danh mục <strong>{cat}</strong></span>
          <button className="btn sm ghost" onClick={() => void renameCat(cat)}><Icon name="edit" size={16} /> Đổi tên</button>
          <button className="btn sm ghost danger" onClick={() => void dropCat(cat)}><Icon name="trash" size={16} /> Bỏ danh mục</button>
        </div>
      ) : null}

      {rows && rows.length > 2 ? (
        <div className="row searchrow">
          <label className="search">
            <Icon name="search" size={18} />
            <input type="search" placeholder="Tìm theo tên đề hoặc nội dung câu hỏi…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm đề" />
          </label>
          <select className="movesel" aria-label="Sắp xếp" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="recent">Mới sửa trước</option>
            <option value="name">Tên A → Z</option>
            <option value="count">Nhiều câu nhất</option>
          </select>
        </div>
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
      {q.trim() && shown.length > 0 ? <p className="muted small" aria-live="polite">{shown.length} đề khớp "{q.trim()}"</p> : null}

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

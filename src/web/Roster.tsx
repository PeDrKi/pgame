import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { DropZone, QUIZ_FILE_ACCEPT } from "./DropZone";
import { readQuizFile, titleFromFileName } from "./fileRead";
import { Icon } from "./icons";
import { ROSTER_MAX_PER_OWNER, ROSTER_MAX_STUDENTS, parseRoster, type RosterStudent } from "../shared/roster";

interface RosterRow { id: string; name: string; count: number; updatedAt: number }

/** Bước "Danh sách lớp" khi tạo phòng: chọn danh sách để chỉ đúng sinh viên trong lớp (đúng MSSV + họ tên) mới vào được phòng. */
export function RosterPicker({ hostKey, value, onChange }: { hostKey: string; value: string | null; onChange: (id: string | null) => void }) {
  const [rows, setRows] = useState<RosterRow[] | null>(null);
  const [err, setErr] = useState("");
  const [dlg, setDlg] = useState<{ id: string | null } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  const load = async () => {
    try {
      const r = await api<{ rosters: RosterRow[] }>("/api/rosters", hostKey);
      setRows(r.rosters); setErr("");
      if (value && !r.rosters.some((x) => x.id === value)) onChange(null); // danh sách đã bị xóa
    } catch (e) { setErr(e instanceof ApiError ? e.message : "Không tải được danh sách lớp."); setRows([]); }
  };
  useEffect(() => { if (hostKey) void load(); }, [hostKey]);

  const del = async (r: RosterRow) => {
    if (confirmDel !== r.id) { setConfirmDel(r.id); return; }
    setConfirmDel(null);
    try { await api(`/api/rosters/${r.id}`, hostKey, { method: "DELETE" }); if (value === r.id) onChange(null); setMsg(`Đã xóa danh sách "${r.name}".`); await load(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : "Không xóa được."); }
  };

  return (
    <>
      <p className="muted">Không bắt buộc. Chọn danh sách để chỉ sinh viên có tên trong lớp (đúng MSSV và họ tên) mới vào được phòng; báo cáo sẽ liệt kê ai <b>vắng mặt</b>. Không chọn thì ai biết mã PIN cũng vào được.</p>
      {err ? <p className="error" role="alert">{err}</p> : null}
      <div className="rosterlist" role="radiogroup" aria-label="Danh sách lớp">
        <label className="check">
          <input type="radio" name="roster" checked={value === null} onChange={() => onChange(null)} />
          <span><strong>Không dùng danh sách lớp</strong><span className="muted">Ai có mã PIN và nhập họ tên, MSSV đều vào được.</span></span>
        </label>
        {rows === null ? <div className="skeleton" aria-busy="true">Đang tải danh sách lớp…</div> : rows.map((r) => (
          <div key={r.id} className="rosterrow">
            <label className="check">
              <input type="radio" name="roster" checked={value === r.id} onChange={() => onChange(r.id)} />
              <span><strong>{r.name}</strong><span className="muted">{r.count} sinh viên</span></span>
            </label>
            <div className="row rostertools">
              <button type="button" className="btn sm" onClick={() => setDlg({ id: r.id })} aria-label={`Sửa danh sách ${r.name}`}>Sửa</button>
              <button type="button" className={`btn sm${confirmDel === r.id ? " danger" : ""}`} onClick={() => del(r)} onBlur={() => setConfirmDel(null)} aria-label={confirmDel === r.id ? `Bấm lần nữa để xóa danh sách ${r.name}` : `Xóa danh sách ${r.name}`}>{confirmDel === r.id ? "Bấm lại để xóa" : "Xóa"}</button>
            </div>
          </div>
        ))}
      </div>
      <div className="row">
        <button type="button" className="btn" onClick={() => setDlg({ id: null })} disabled={(rows?.length ?? 0) >= ROSTER_MAX_PER_OWNER}><Icon name="plus" size={16} /> Thêm danh sách lớp</button>
        <span className="muted small" role="status">{msg}</span>
      </div>
      {dlg ? <RosterDialog hostKey={hostKey} editId={dlg.id} onClose={() => setDlg(null)} onSaved={async (id, name) => { setDlg(null); setMsg(`Đã lưu danh sách "${name}".`); await load(); onChange(id); }} /> : null}
    </>
  );
}

function RosterDialog({ hostKey, editId, onClose, onSaved }: { hostKey: string; editId: string | null; onClose: () => void; onSaved: (id: string, name: string) => void }) {
  const [name, setName] = useState("");
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(!!editId);
  const panel = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLInputElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    opener.current = document.activeElement;
    first.current?.focus();
    return () => { (opener.current as HTMLElement | null)?.focus?.(); };
  }, []);
  useEffect(() => {
    if (!editId) return;
    api<{ name: string; students: RosterStudent[] }>(`/api/rosters/${editId}`, hostKey)
      .then((r) => { setName(r.name); setRaw("MSSV\tHọ và tên\n" + r.students.map((s) => `${s.sid}\t${s.name}`).join("\n")); })
      .catch((e) => setErr(e instanceof ApiError ? e.message : "Không tải được danh sách."))
      .finally(() => setLoading(false));
  }, [editId]);

  const parsed = raw.trim() ? parseRoster(raw) : null;
  const ok = !!parsed && !parsed.error && name.trim().length > 0;

  const onFiles = async (files: File[]) => {
    setErr("");
    try { const t = await readQuizFile(files[0]); setRaw(t); if (!name.trim()) setName(titleFromFileName(files[0].name)); }
    catch (e) { setErr(e instanceof Error ? e.message : "Không đọc được file."); }
  };

  const save = async () => {
    if (!ok || !parsed) return;
    setBusy(true); setErr("");
    try {
      const body = { name: name.trim(), students: parsed.students };
      const r = editId
        ? await api<{ id: string }>(`/api/rosters/${editId}`, hostKey, { method: "PUT", body })
        : await api<{ id: string }>("/api/rosters", hostKey, { method: "POST", body });
      onSaved(editId ?? r.id, name.trim());
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 400 ? `Không lưu được: danh sách không hợp lệ hoặc đã có ${ROSTER_MAX_PER_OWNER} danh sách.` : e instanceof ApiError ? e.message : "Không lưu được.");
    } finally { setBusy(false); }
  };

  const keydown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (e.key === "Tab") {
      const f = [...(panel.current?.querySelectorAll<HTMLElement>("button:not(:disabled), textarea, select, input:not([hidden])") ?? [])];
      if (!f.length) return;
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
  };

  return (
    <div className="qroverlay" role="dialog" aria-modal="true" aria-labelledby="rs-title" onClick={onClose} onKeyDown={keydown}>
      <div className="qrpanel wppanel" ref={panel} onClick={(e) => e.stopPropagation()}>
        <h2 id="rs-title" className="wp-title">{editId ? "Sửa danh sách lớp" : "Thêm danh sách lớp"}</h2>
        <p className="muted small wp-help">Dán từ Excel (hai cột MSSV và Họ tên) hoặc chọn file Excel/CSV. Có tiêu đề cột thì tốt: nhận cả "Họ đệm" và "Tên" tách riêng. Tối đa {ROSTER_MAX_STUDENTS} sinh viên.</p>
        {loading ? <p className="muted" aria-busy="true">Đang tải…</p> : null}
        <label className="field">
          <span className="label">Tên danh sách</span>
          <input ref={first} id="rs-name" type="text" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ví dụ: DHKTPM15A – Lập trình Web" />
        </label>
        <DropZone onFiles={onFiles} compact>hoặc bấm để chọn file (.xlsx, .csv)</DropZone>
        <label className="field wp-field">
          <span className="label">Hoặc dán danh sách</span>
          <textarea id="rs-text" className="wp-text" rows={7} value={raw} onChange={(e) => setRaw(e.target.value)} spellCheck={false} placeholder={"MSSV\tHọ và tên\n21001234\tNguyễn Văn An\n21001235\tTrần Thị Bình"} />
        </label>
        <div className="wp-result" role="status" aria-live="polite">
          {!parsed ? <span className="muted">Chưa có nội dung.</span> : parsed.error ? <span className="error">{parsed.error}</span> : <span>Đọc được <b>{parsed.students.length}</b> sinh viên.</span>}
          {parsed?.warnings.map((w, i) => <div key={i} className="warn small">{w}</div>)}
        </div>
        {parsed && !parsed.error ? (
          <ol className="wp-list" aria-label="Xem trước danh sách">
            {parsed.students.slice(0, 5).map((s) => <li key={s.sid}><b>{s.sid}</b> · {s.name}</li>)}
            {parsed.students.length > 5 ? <li className="muted">… và {parsed.students.length - 5} sinh viên nữa</li> : null}
          </ol>
        ) : null}
        {err ? <p className="error" role="alert">{err}</p> : null}
        <div className="row wp-foot">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="button" className="btn primary" disabled={!ok || busy} onClick={save}>{busy ? "Đang lưu…" : "Lưu danh sách"}</button>
        </div>
      </div>
    </div>
  );
}

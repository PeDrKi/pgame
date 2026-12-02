import { useMemo, useState } from "react";
import { notifyUnauthorized } from "./api";
import { CategoryBar, catLabel, categoriesOf, groupRows, type CatFilter } from "./Categories";
import { Icon } from "./icons";
import { fetchQuiz, fmtDate, useQuizList, type QuizRow } from "./Library";
import { importQuiz } from "./quizImport";

export interface Draft { text: string; title: string; quizId: string | null; mode: "live" | "self" }
export const emptyDraft = (): Draft => ({ text: "", title: "", quizId: null, mode: "live" });

interface Props {
  hostKey: string;
  draft: Draft;
  setDraft: (d: Draft) => void;
  onCreated: (pin: string) => void;
  onCompose: () => void;
}

/** Tạo phòng: chọn đề trong kho (hoặc đề vừa soạn), chọn cách chơi, bấm tạo. */
export function CreateRoom({ hostKey, draft, setDraft, onCreated, onCompose }: Props) {
  const { rows, err: listErr, setErr: setListErr } = useQuizList(hostKey);
  const [pickBusy, setPickBusy] = useState("");
  const [cat, setCat] = useState<CatFilter>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const report = useMemo(() => importQuiz(draft.text), [draft.text]);
  const ready = report.questions.length > 0 && report.errors.length === 0;
  const unsaved = draft.quizId === null && draft.text.trim() !== "";
  const hasCats = categoriesOf(rows ?? []).length > 0;
  const visible = (rows ?? []).filter((r) => cat === null || r.category === cat);
  const groups = cat === null && hasCats ? groupRows(visible) : [{ name: "", rows: visible }];

  const pickBtn = (r: QuizRow) => {
    const on = draft.quizId === r.id;
    return (
      <li key={r.id}>
        <button className={on ? "pick on" : "pick"} role="radio" aria-checked={on} disabled={pickBusy === r.id} onClick={() => void pick(r.id)}>
          <span className="pick-title">{r.title}</span>
          <span className="chips"><span className="chip">{r.question_count} câu</span><span className="chip muted">{fmtDate(r.updated_at)}</span></span>
          {on ? <span className="pick-check"><Icon name="check" size={16} /></span> : null}
        </button>
      </li>
    );
  };

  async function pick(id: string) {
    if (id === draft.quizId || pickBusy) return;
    setPickBusy(id); setListErr("");
    try {
      const d = await fetchQuiz(hostKey, id);
      setDraft({ ...draft, text: d.text, title: d.title, quizId: d.id });
    } catch (e) { setListErr((e as Error).message); } finally { setPickBusy(""); }
  }

  async function create() {
    setErr("");
    if (!ready) return;
    setBusy(true);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000); // mạng yếu: chờ tối đa 20 giây rồi báo để bấm lại, không treo mãi
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { authorization: `Bearer ${hostKey}`, "content-type": "application/json" },
        body: JSON.stringify({ quiz: report.questions, title: draft.title.trim() || undefined, quizId: draft.quizId ?? undefined, settings: { mode: draft.mode } }),
        signal: ctl.signal,
      });
      if (res.status === 401) { notifyUnauthorized(); return; }
      if (!res.ok) return setErr(`Không tạo được phòng: ${await res.text()}`);
      onCreated(((await res.json()) as { pin: string }).pin);
    } catch {
      setErr(ctl.signal.aborted ? "Mạng chậm quá nên chưa tạo được phòng. Hãy bấm lại (đề của bạn vẫn còn nguyên)." : "Không kết nối được máy chủ. Kiểm tra mạng rồi bấm lại.");
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }

  return (
    <>
      <div className="phead">
        <div>
          <h1>Tạo phòng chơi</h1>
          <p className="muted">Chọn đề, chọn cách chơi rồi bấm tạo. Học sinh vào bằng mã PIN.</p>
        </div>
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2><span className="stepnum">1</span> Chọn đề</h2>
          <button className="btn sm" onClick={onCompose}><Icon name="plus" size={16} /> Soạn đề mới</button>
        </div>
        {listErr ? <p className="error" role="alert">{listErr}</p> : null}
        {rows === null ? <div className="skeleton" aria-busy="true">Đang tải kho bộ đề…</div> : null}
        {rows && rows.length === 0 && !unsaved && !listErr ? (
          <div className="empty compact">
            <p className="muted">Kho chưa có đề nào. Hãy soạn đề đầu tiên.</p>
            <button className="btn primary" onClick={onCompose}><Icon name="plus" size={18} /> Soạn đề mới</button>
          </div>
        ) : null}
        {rows ? <CategoryBar rows={rows} value={cat} onChange={setCat} /> : null}
        {unsaved ? (
          <ul className="picks" role="radiogroup" aria-label="Đề đang soạn">
            <li>
              <button className="pick on" role="radio" aria-checked="true">
                <span className="pick-title">{draft.title.trim() || "Đề không tên"}</span>
                <span className="chips"><span className="chip warnchip">Chưa lưu vào kho</span><span className="chip">{report.questions.length} câu</span></span>
                <span className="pick-check"><Icon name="check" size={16} /></span>
              </button>
            </li>
          </ul>
        ) : null}
        {groups.map((g) => (
          <div key={g.name || "all"} className="group">
            {cat === null && hasCats ? <h3 className="group-title sm">{catLabel(g.name)} <span className="catn">{g.rows.length}</span></h3> : null}
            <ul className="picks" role="radiogroup" aria-label={g.name ? `Đề ${g.name}` : "Chọn đề"}>{g.rows.map(pickBtn)}</ul>
          </div>
        ))}
        {draft.text.trim() && !ready ? <p className="error">Đề đang chọn có lỗi, hãy mở trong "Kho bộ đề" để sửa.</p> : null}
      </section>

      <section className="panel">
        <div className="panel-head"><h2><span className="stepnum">2</span> Cách chơi</h2></div>
        <div className="modecards" role="radiogroup" aria-label="Cách chơi">
          <label className={draft.mode === "live" ? "modecard on" : "modecard"}>
            <input type="radio" name="mode" checked={draft.mode === "live"} onChange={() => setDraft({ ...draft, mode: "live" })} />
            <span className="modecard-icon"><Icon name="live" size={26} /></span>
            <strong>Cả lớp cùng làm</strong>
            <span className="muted">Giáo viên điều khiển từng câu, hiện kết quả và bảng xếp hạng sau mỗi câu.</span>
          </label>
          <label className={draft.mode === "self" ? "modecard on" : "modecard"}>
            <input type="radio" name="mode" checked={draft.mode === "self"} onChange={() => setDraft({ ...draft, mode: "self" })} />
            <span className="modecard-icon"><Icon name="solo" size={26} /></span>
            <strong>Học sinh tự làm bài</strong>
            <span className="muted">Mỗi em làm theo tốc độ riêng. Giáo viên theo dõi tiến độ trực tiếp trên bảng.</span>
          </label>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><h2><span className="stepnum">3</span> Tên buổi chơi</h2></div>
        <label className="field">
          <span className="label">Hiện trong báo cáo</span>
          <input type="text" maxLength={120} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Ví dụ: Toán 5 – Ôn tập chương 3" />
        </label>
      </section>

      <div className="actionbar">
        <div className="actionbar-in">
          <div className="grow">{err ? <span className="error" role="alert">{err}</span> : <span className="muted">{ready ? `Đã chọn ${report.questions.length} câu · ${draft.mode === "self" ? "học sinh tự làm" : "cả lớp cùng làm"}` : "Hãy chọn một đề để tạo phòng."}</span>}</div>
          <button className="btn primary big" disabled={busy || !hostKey || !ready} onClick={create}>
            <Icon name="play" size={18} /> {busy ? "Đang tạo…" : ready ? `Tạo phòng với ${report.questions.length} câu` : "Tạo phòng"}
          </button>
        </div>
      </div>
    </>
  );
}

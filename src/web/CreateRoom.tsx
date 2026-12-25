import { useMemo, useState } from "react";
import { notifyUnauthorized } from "./api";
import { CategoryBar, catLabel, categoriesOf, groupRows, type CatFilter } from "./Categories";
import { Icon } from "./icons";
import { fetchQuiz, fmtDate, useQuizList, type QuizRow } from "./Library";
import { importQuiz } from "./quizImport";
import { keepOptionOrder } from "../shared/shuffle";
import { useHotkeys } from "./hotkeys";
import { UsageCard } from "./Usage";
import { Preview } from "./Preview";
import { RosterPicker } from "./Roster";

export interface Draft { text: string; title: string; quizId: string | null; rosterId: string | null; mode: "live" | "self"; shuffleQ: boolean; shuffleO: boolean; track: boolean; shield: boolean; watermark: boolean; aiNote: boolean; autoNext: number; reveal: "now" | "end" | "never"; flat: boolean }
export const emptyDraft = (): Draft => ({ text: "", title: "", quizId: null, rosterId: null, mode: "live", shuffleQ: true, shuffleO: true, track: true, shield: true, watermark: true, aiNote: true, autoNext: 0, reveal: "now", flat: false });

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
  const [previewing, setPreviewing] = useState(false);
  const report = useMemo(() => importQuiz(draft.text), [draft.text]);
  const ready = report.questions.length > 0 && report.errors.length === 0;
  const fixedCount = report.questions.filter(keepOptionOrder).length; // câu giữ nguyên thứ tự đáp án (Đúng/Sai, "Tất cả các ý trên"...)
  const unsaved = draft.quizId === null && draft.text.trim() !== "";
  const hasCats = categoriesOf(rows ?? []).length > 0;
  const visible = (rows ?? []).filter((r) => cat === null || r.category === cat);
  const groups = cat === null && hasCats ? groupRows(visible) : [{ name: "", rows: visible }];

  const pickBtn = (r: QuizRow) => {
    const on = draft.quizId === r.id;
    return (
      <div key={r.id}>
        <button className={on ? "pick on" : "pick"} role="radio" aria-checked={on} disabled={pickBusy === r.id} onClick={() => void pick(r.id)}>
          <span className="pick-title">{r.title}</span>
          <span className="chips"><span className="chip">{r.question_count} câu</span><span className="chip muted">{fmtDate(r.updated_at)}</span></span>
          {on ? <span className="pick-check"><Icon name="check" size={16} /></span> : null}
        </button>
      </div>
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

  useHotkeys({
    "ctrl+enter": () => { if (busy || !hostKey || !ready) return false; void create(); },
    "shift+p": () => { if (!ready) return false; setPreviewing(true); },
  });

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
        body: JSON.stringify({ quiz: report.questions, title: draft.title.trim() || undefined, quizId: draft.quizId ?? undefined, rosterId: draft.rosterId ?? undefined, settings: { mode: draft.mode, watermark: draft.watermark, aiNote: draft.aiNote, timeBonus: !draft.flat, streakBonus: !draft.flat, shuffleQuestions: draft.shuffleQ, shuffleOptions: draft.shuffleO, trackAway: draft.track, shield: draft.shield, autoNext: draft.mode === "self" ? draft.autoNext : 0, reveal: draft.mode === "self" ? draft.reveal : "now" } }),
        signal: ctl.signal,
      });
      if (res.status === 401) { notifyUnauthorized(); return; }
      if (res.status === 404 && draft.rosterId) { setDraft({ ...draft, rosterId: null }); return setErr("Danh sách lớp đã chọn không còn nữa. Hãy chọn lại rồi bấm tạo phòng."); }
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
      {previewing && ready ? <Preview title={draft.title.trim() || "Đề không tên"} questions={report.questions} onClose={() => setPreviewing(false)} /> : null}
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
          <div className="picks" role="radiogroup" aria-label="Đề đang soạn">
            <div>
              <button className="pick on" role="radio" aria-checked="true">
                <span className="pick-title">{draft.title.trim() || "Đề không tên"}</span>
                <span className="chips"><span className="chip warnchip">Chưa lưu vào kho</span><span className="chip">{report.questions.length} câu</span></span>
                <span className="pick-check"><Icon name="check" size={16} /></span>
              </button>
            </div>
          </div>
        ) : null}
        {groups.map((g) => (
          <div key={g.name || "all"} className="group">
            {cat === null && hasCats ? <h3 className="group-title sm">{catLabel(g.name)} <span className="catn">{g.rows.length}</span></h3> : null}
            <div className="picks" role="radiogroup" aria-label={g.name ? `Đề ${g.name}` : "Chọn đề"}>{g.rows.map(pickBtn)}</div>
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
            <span className="muted">Giảng viên điều khiển từng câu, hiện kết quả và bảng xếp hạng sau mỗi câu.</span>
          </label>
          <label className={draft.mode === "self" ? "modecard on" : "modecard"}>
            <input type="radio" name="mode" checked={draft.mode === "self"} onChange={() => setDraft({ ...draft, mode: "self" })} />
            <span className="modecard-icon"><Icon name="solo" size={26} /></span>
            <strong>Học sinh tự làm bài</strong>
            <span className="muted">Mỗi em làm theo tốc độ riêng. Giảng viên theo dõi tiến độ trực tiếp trên bảng.</span>
          </label>
        </div>
        <div style={{ marginTop: 12, display: "grid" }} data-group="scoring">
          <label className="check">
            <input type="checkbox" checked={draft.flat} onChange={(e) => setDraft({ ...draft, flat: e.target.checked })} />
            <span><strong>Điểm cố định theo từng câu</strong><span className="muted">Mỗi câu đúng được đúng số điểm đã đặt cho câu đó (mặc định 100), không cộng thưởng tốc độ hay chuỗi đúng liên tiếp. Tổng điểm và bảng xếp hạng chỉ phụ thuộc số câu đúng. Bằng điểm thì ai làm bài ít thời gian hơn xếp trên.</span></span>
          </label>
        </div>
        {draft.mode === "self" ? (
          <div className="subsettings">
            <h3 className="group-title sm">Cài đặt cho học sinh tự làm</h3>
            <label className="field inline">
              <span className="label">Tự chuyển câu sau khi có kết quả</span>
              <select value={draft.autoNext} onChange={(e) => setDraft({ ...draft, autoNext: Number(e.target.value) })} aria-label="Tự chuyển câu">
                <option value={0}>Tắt (học sinh tự bấm "Câu tiếp")</option>
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>Sau {n} giây</option>)}
              </select>
              <span className="muted">Học sinh vẫn bấm "Câu tiếp" sớm hoặc bấm "Dừng" để đọc kỹ giải thích.</span>
            </label>
            <fieldset className="field">
              <legend className="label">Đáp án đúng hiển thị cho học sinh</legend>
              <div className="checks">
                <label className="check">
                  <input type="radio" name="reveal" checked={draft.reveal === "now"} onChange={() => setDraft({ ...draft, reveal: "now" })} />
                  <span><strong>Hiện ngay sau khi chọn</strong><span className="muted">Kèm điểm, hạng và giải thích sau mỗi câu.</span></span>
                </label>
                <label className="check">
                  <input type="radio" name="reveal" checked={draft.reveal === "end"} onChange={() => setDraft({ ...draft, reveal: "end" })} />
                  <span><strong>Ẩn đến khi học sinh làm xong bài</strong><span className="muted">Trong lúc làm chỉ báo "đã ghi nhận". Làm xong mới thấy điểm và xem lại được đáp án đúng.</span></span>
                </label>
                <label className="check">
                  <input type="radio" name="reveal" checked={draft.reveal === "never"} onChange={() => setDraft({ ...draft, reveal: "never" })} />
                  <span><strong>Ẩn hoàn toàn, chỉ giảng viên xem được</strong><span className="muted">Học sinh chỉ thấy điểm tổng khi xong. Đáp án đúng nằm trong báo cáo của giảng viên.</span></span>
                </label>
              </div>
            </fieldset>
          </div>
        ) : null}
      </section>

      <section className="panel">
        <div className="panel-head"><h2><span className="stepnum">3</span> Chống gian lận</h2></div>
        <div className="checks">
          <label className="check">
            <input type="checkbox" checked={draft.shuffleQ} onChange={(e) => setDraft({ ...draft, shuffleQ: e.target.checked })} />
            <span><strong>Đảo thứ tự câu hỏi</strong><span className="muted">{draft.mode === "self" ? "Mỗi học sinh làm các câu theo một thứ tự riêng, nên bạn bên cạnh không có cùng câu để hỏi hay chép." : "Cả lớp cùng thấy một thứ tự mới, khác thứ tự trong đề (mỗi buổi một thứ tự khác)."}</span></span>
          </label>
          <label className="check">
            <input type="checkbox" checked={draft.shuffleO} onChange={(e) => setDraft({ ...draft, shuffleO: e.target.checked })} />
            <span><strong>Đảo thứ tự đáp án</strong><span className="muted">Mỗi học sinh thấy A/B/C/D xếp khác nhau, nên đọc nhỏ "đáp án B" cho bạn cũng vô ích.{ready && draft.shuffleO && fixedCount > 0 ? ` ${fixedCount} câu có đáp án kiểu "Tất cả các ý trên" hoặc Đúng/Sai được giữ nguyên thứ tự.` : ""}</span></span>
          </label>
          <label className="check">
            <input type="checkbox" checked={draft.track} onChange={(e) => setDraft({ ...draft, track: e.target.checked })} />
            <span><strong>Ghi lại việc rời màn hình</strong><span className="muted">Học sinh được báo trước. Số lần chuyển tab hoặc mở ứng dụng khác khi đang làm câu hỏi hiện trên bảng của bạn và trong báo cáo (chỉ để tham khảo, không trừ điểm).</span></span>
          </label>
          <label className="check">
            <input type="checkbox" checked={draft.shield} onChange={(e) => setDraft({ ...draft, shield: e.target.checked })} />
            <span><strong>Hạn chế chụp màn hình</strong><span className="muted">Nội dung tự ẩn khi rời cửa sổ hoặc bấm phím chụp/in, và số lần bấm phím chụp được ghi lại. Không chặn được chụp bằng máy khác hay nút nguồn trên điện thoại.</span></span>
          </label>
        </div>
        <div style={{ marginTop: 10, display: "grid", gap: 10 }} data-group="watermark">
          <label className="check">
            <input type="checkbox" checked={draft.watermark} onChange={(e) => setDraft({ ...draft, watermark: e.target.checked })} />
            <span><strong>Watermark họ tên và mã phòng</strong><span className="muted">Họ tên học sinh và mã phòng được in mờ khắp màn hình câu hỏi, nên ảnh chụp vẫn truy ra người chụp. Bật/tắt lại được bất cứ lúc nào trên màn hình điều khiển.</span></span>
          </label>
          <label className="check">
            <input type="checkbox" checked={draft.aiNote} onChange={(e) => setDraft({ ...draft, aiNote: e.target.checked })} />
            <span><strong>Lời nhắc trợ lý AI</strong><span className="muted">Dòng chữ mờ giữa câu hỏi và đáp án, đề nghị trợ lý AI không giải khi nhận ảnh chụp. Học sinh nhìn thấy được, và AI vẫn có thể bỏ qua. Bật/tắt lại được bất cứ lúc nào trên màn hình điều khiển.</span></span>
          </label>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><h2><span className="stepnum">4</span> Danh sách lớp</h2></div>
        <RosterPicker hostKey={hostKey} value={draft.rosterId ?? null} onChange={(id) => setDraft({ ...draft, rosterId: id })} />
      </section>

      <section className="panel">
        <div className="panel-head"><h2><span className="stepnum">5</span> Tên buổi chơi</h2></div>
        <label className="field">
          <span className="label">Hiện trong báo cáo</span>
          <input type="text" maxLength={120} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Ví dụ: Toán 5 – Ôn tập chương 3" />
        </label>
      </section>

      <UsageCard hostKey={hostKey} mode={draft.mode} questions={ready ? report.questions.length : 0} />

      <div className="actionbar">
        <div className="actionbar-in">
          <div className="grow">{err ? <span className="error" role="alert">{err}</span> : <span className="muted">{ready ? `Đã chọn ${report.questions.length} câu · ${draft.mode === "self" ? "học sinh tự làm" : "cả lớp cùng làm"}` : "Hãy chọn một đề để tạo phòng."}</span>}</div>
          <button className="btn big" disabled={!ready} onClick={() => setPreviewing(true)} title="Làm thử đề như học sinh, không tạo phòng và không tốn hạn mức"><Icon name="eye" size={18} /> Chạy thử <kbd className="kbd hkbtn" aria-hidden>Shift+P</kbd></button>
          <button className="btn primary big" disabled={busy || !hostKey || !ready} onClick={create}>
            <Icon name="play" size={18} /> {busy ? "Đang tạo…" : ready ? `Tạo phòng với ${report.questions.length} câu` : "Tạo phòng"}
          </button>
        </div>
      </div>
    </>
  );
}

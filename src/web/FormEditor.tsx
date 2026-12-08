import { useEffect, useRef, useState } from "react";
import { useHotkeys } from "./hotkeys";
import { Icon } from "./icons";
import { Rich } from "./Math";
import { MAX_QUESTIONS } from "./quizImport";
import { WordPaste } from "./WordPaste";
import { blankDraft, canAdd, draftIssue, draftsToText, isBlankDraft, LETTERS, MAX_POINTS, TIME_PRESETS, textToDrafts, toggleCorrect, withType, type Draft } from "./formModel";

/**
 * Soạn đề bằng biểu mẫu: mỗi câu một thẻ (đề bài, phương án A-D, đáp án đúng, thời gian, điểm, giải thích).
 * Văn bản đề vẫn là nguồn duy nhất: mỗi lần sửa, biểu mẫu ghi lại thành CSV; khi văn bản đổi từ bên ngoài (thả file, dùng đề mẫu, sửa ở dạng bảng) thì biểu mẫu đọc lại.
 */
export function FormEditor({ text, onText }: { text: string; onText: (t: string) => void }) {
  const [drafts, setDrafts] = useState<Draft[]>(() => startDrafts(text));
  // Các văn bản biểu mẫu vừa ghi ra. Phản hồi của trình soạn có thể đến muộn sau vài lần gõ liên tiếp, nên giữ vài bản gần nhất:
  // chỉ khi `text` không phải bản nào trong số đó thì mới là bị đổi từ bên ngoài (thả file, dùng đề mẫu, sửa ở dạng bảng).
  const emitted = useRef<string[]>([text]);
  const focusKey = useRef<string | null>(null);
  const [showAll, setShowAll] = useState(false); // đã bấm "Đến câu cần sửa": hiện lỗi ở mọi thẻ
  // Câu vừa xóa (mới nhất ở cuối) để "Hoàn tác"; không tự biến mất để người dùng bàn phím/đọc màn hình không bị lỡ
  const [trash, setTrash] = useState<{ d: Draft; at: number; no: number }[]>([]);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null); // đang kéo thả: từ vị trí nào, thả vào vị trí nào
  const dragRef = useRef<{ from: number; to: number; y: number; id: number } | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false); // hộp thoại "Dán từ Word"
  const [live, setLive] = useState(""); // thông báo cho trình đọc màn hình (thêm/xóa/di chuyển câu)

  useEffect(() => {
    if (!emitted.current.includes(text)) {
      emitted.current = [text];
      setDrafts(startDrafts(text));
      setTrash([]);
    }
  }, [text]);

  useEffect(() => {
    if (focusKey.current) { document.getElementById(`q-prompt-${focusKey.current}`)?.focus(); focusKey.current = null; }
  });

  const commit = (next: Draft[], say = "") => {
    setDrafts(next);
    const t = draftsToText(next);
    emitted.current = [...emitted.current.slice(-7), t];
    onText(t);
    if (say) setLive(say);
  };
  const edit = (i: number, d: Draft) => commit(drafts.map((x, k) => (k === i ? d : x)));
  const add = () => { const d = blankDraft(); focusKey.current = d.key; commit([...drafts, d], `Đã thêm câu ${drafts.length + 1}`); };
  const remove = (i: number) => {
    const d = drafts[i];
    const next = drafts.filter((_, k) => k !== i);
    if (isBlankDraft(d)) { commit(next, `Đã xóa câu ${i + 1}`); return; }
    setTrash((t) => [...t.slice(-19), { d, at: i, no: i + 1 }]);
    const nb = next[Math.min(i, next.length - 1)];
    if (nb) focusKey.current = nb.key;
    commit(next, `Đã xóa câu ${i + 1}. Nhấn nút Hoàn tác để khôi phục`);
  };
  const undo = () => {
    const last = trash[trash.length - 1];
    if (!last || !canAdd(drafts.length)) return;
    const at = Math.min(last.at, drafts.length);
    const base = drafts.length === 1 && isBlankDraft(drafts[0]) ? [] : drafts; // đề chỉ còn một thẻ trống thì thay luôn
    const at2 = Math.min(at, base.length);
    setTrash(trash.slice(0, -1));
    focusKey.current = last.d.key;
    commit([...base.slice(0, at2), last.d, ...base.slice(at2)], `Đã khôi phục câu ${at2 + 1}`);
  };
  useHotkeys({
    "ctrl+z": (e) => {
      const t = e.target as HTMLElement | null;
      if (!trash.length || pasteOpen || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !/^(checkbox|radio|button)$/i.test((t as HTMLInputElement).type || "")) || t?.isContentEditable) return false; // đang gõ chữ: giữ Hoàn tác của ô nhập
      undo(); return true;
    },
  });
  const addMany = (ds: Draft[]) => {
    // bỏ các câu trống ở cuối (thường là câu mẫu trống ban đầu) trước khi nối thêm
    const base = [...drafts]; while (base.length && isBlankDraft(base[base.length - 1])) base.pop();
    const next = [...base, ...ds].slice(0, MAX_QUESTIONS);
    const added = next.length - base.length;
    if (added > 0) focusKey.current = next[base.length].key;
    setPasteOpen(false);
    commit(next, `Đã thêm ${added} câu từ văn bản dán, từ câu ${base.length + 1} đến câu ${next.length}`);
  };
  const dup = (i: number) => { const c = { ...drafts[i], key: blankDraft().key, options: [...drafts[i].options] as Draft["options"], correct: [...drafts[i].correct] }; focusKey.current = c.key; commit([...drafts.slice(0, i + 1), c, ...drafts.slice(i + 1)], `Đã nhân bản câu ${i + 1} thành câu ${i + 2}`); };
  const move = (i: number, to: number, keepHandle = false) => {
    if (to < 0 || to >= drafts.length || to === i) return;
    const a = [...drafts]; const [x] = a.splice(i, 1); a.splice(to, 0, x);
    commit(a, `Câu ${i + 1} đã chuyển ${to < i ? "lên" : "xuống"} vị trí ${to + 1}`);
    setTimeout(() => {
      if (keepHandle) document.getElementById(`q-handle-${x.key}`)?.focus({ preventScroll: true });
      document.getElementById(`q-card-${x.key}`)?.scrollIntoView({ block: "nearest" });
    }, 0);
  };

  // Kéo thả bằng chuột/cảm ứng qua con trỏ (pointer events) trên nút nắm; bàn phím dùng mũi tên trên chính nút nắm hoặc nút lên/xuống
  const slotAt = (y: number, from: number) => {
    const els = [...document.querySelectorAll<HTMLElement>(".qcards > .qcard")];
    let to = 0;
    els.forEach((el, k) => { if (k === from) return; const r = el.getBoundingClientRect(); if (y > r.top + r.height / 2) to++; });
    return Math.min(to, els.length - 1);
  };
  const dragStart = (i: number, e: React.PointerEvent) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = { from: i, to: i, y: e.clientY, id: e.pointerId };
    setDrag({ from: i, to: i });
  };
  const dragMove = (e: React.PointerEvent) => {
    const r = dragRef.current; if (!r) return;
    r.y = e.clientY;
    const to = slotAt(e.clientY, r.from);
    if (to !== r.to) { r.to = to; setDrag({ from: r.from, to }); }
  };
  const dragEnd = (cancel: boolean) => {
    const r = dragRef.current; if (!r) return;
    dragRef.current = null; setDrag(null);
    if (!cancel && r.to !== r.from) move(r.from, r.to, true);
    else document.getElementById(`q-handle-${drafts[r.from]?.key}`)?.focus({ preventScroll: true });
  };
  useEffect(() => { // cuộn trang khi kéo sát mép trên/dưới
    if (!drag) return;
    const t = setInterval(() => {
      const r = dragRef.current; if (!r) return;
      const h = window.innerHeight;
      const dy = r.y < 90 ? -14 : r.y > h - 110 ? 14 : 0;
      if (dy) { window.scrollBy(0, dy); const to = slotAt(r.y, r.from); if (to !== r.to) { r.to = to; setDrag({ from: r.from, to }); } }
    }, 16);
    return () => clearInterval(t);
  }, [drag !== null]);
  useEffect(() => { // Esc huỷ thao tác kéo
    if (!drag) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); dragEnd(true); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [drag !== null]);

  const gotoBad = () => {
    setShowAll(true);
    const first = drafts.find((d) => !isBlankDraft(d) && draftIssue(d));
    if (first) { const el = document.getElementById(`q-card-${first.key}`); el?.scrollIntoView({ block: "center" }); document.getElementById(`q-prompt-${first.key}`)?.focus({ preventScroll: true }); }
  };
  const bad = drafts.filter((d) => !isBlankDraft(d) && draftIssue(d)).length;
  const used = drafts.filter((d) => !isBlankDraft(d)).length;

  return (
    <div className="formed">
      <div role="status" aria-live="polite" className="sr-only">{live}</div>
      {trash.length ? (
        <div className="formundo" role="group" aria-label="Hoàn tác xóa câu">
          <span>Đã xóa câu {trash[trash.length - 1].no}{trash.length > 1 ? ` (và ${trash.length - 1} câu xóa trước đó có thể khôi phục)` : ""}.</span>
          <button type="button" className="btn sm" onClick={undo} disabled={!canAdd(drafts.length)}>Hoàn tác</button>
          <button type="button" className="btn sm ghost icononly" onClick={() => setTrash([])} aria-label="Bỏ qua, không hoàn tác nữa" title="Đóng"><Icon name="close" size={16} /></button>
        </div>
      ) : null}
      {drafts.length === 0 ? <p className="muted">Chưa có câu nào. Bấm “Thêm câu hỏi” để bắt đầu.</p> : null}
      <ol className="qcards">
        {drafts.map((d, i) => (
          <QCard key={d.key} d={d} i={i} n={drafts.length} onChange={(x) => edit(i, x)} onRemove={() => remove(i)} onDup={() => dup(i)} onMove={(to, keep) => move(i, to, keep)} canDup={canAdd(drafts.length)} showAll={showAll}
            dragState={!drag ? "" : drag.from === i ? "dragging" : drag.to === i ? (drag.to > drag.from ? "drop-after" : "drop-before") : ""}
            onDragStart={(e) => dragStart(i, e)} onDragMove={dragMove} onDragEnd={dragEnd} />
        ))}
      </ol>
      <div className="row formfoot">
        <button type="button" className="btn" onClick={add} disabled={!canAdd(drafts.length)}><Icon name="plus" size={16} /> Thêm câu hỏi</button>
        <button type="button" className="btn" onClick={() => setPasteOpen(true)} disabled={!canAdd(drafts.length)} aria-haspopup="dialog"><Icon name="copy" size={16} /> Dán từ Word</button>
        <span className="muted small" role="status">{used} câu{bad ? ` · ${bad} câu cần sửa` : used ? " · đều hợp lệ" : ""}{!canAdd(drafts.length) ? ` · tối đa ${MAX_QUESTIONS} câu` : ""}</span>
        {bad ? <button type="button" className="btn sm" onClick={gotoBad}>Đến câu cần sửa</button> : null}
      </div>
      {pasteOpen ? <WordPaste room={MAX_QUESTIONS - drafts.filter((d, k) => !(isBlankDraft(d) && drafts.slice(k).every(isBlankDraft))).length} onAdd={addMany} onClose={() => setPasteOpen(false)} /> : null}
    </div>
  );
}

function startDrafts(text: string): Draft[] {
  const r = textToDrafts(text);
  if (r.error || r.drafts.length === 0) return text.trim() === "" ? [blankDraft()] : r.drafts;
  return r.drafts;
}

const timeKind = (t: string) => (t === "none" ? "none" : (TIME_PRESETS as readonly number[]).includes(Number(t)) && String(Number(t)) === t ? t : "custom");

function QCard({ d, i, n, onChange, onRemove, onDup, onMove, canDup, showAll, dragState, onDragStart, onDragMove, onDragEnd }: { d: Draft; i: number; n: number; onChange: (d: Draft) => void; onRemove: () => void; onDup: () => void; onMove: (to: number, keepHandle?: boolean) => void; canDup: boolean; showAll: boolean; dragState: string; onDragStart: (e: React.PointerEvent) => void; onDragMove: (e: React.PointerEvent) => void; onDragEnd: (cancel: boolean) => void }) {
  const id = d.key;
  const no = i + 1;
  const issue = isBlankDraft(d) ? null : draftIssue(d);
  const [touched, setTouched] = useState(false); // chỉ hiện lỗi sau khi rời khỏi thẻ lần đầu, để không báo lỗi khi mới gõ dở
  const showIssue = issue && (touched || showAll);
  const [customTime, setCustomTime] = useState(false);
  const kind = customTime ? "custom" : timeKind(d.time);
  const multi = d.type === "multi";
  return (
    <li className={`qcard${showIssue ? " bad" : ""}${dragState ? " " + dragState : ""}`} id={`q-card-${id}`} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTouched(true); }}>
      <div className="qcard-head">
        <button
          type="button"
          id={`q-handle-${id}`}
          className="draghandle"
          aria-label={`Kéo để đổi thứ tự câu ${no}. Bàn phím: mũi tên lên hoặc xuống`}
          title="Kéo để đổi thứ tự"
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={() => onDragEnd(false)}
          onPointerCancel={() => onDragEnd(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") { e.preventDefault(); onMove(i - 1, true); }
            else if (e.key === "ArrowDown") { e.preventDefault(); onMove(i + 1, true); }
          }}
        ><Icon name="grip" size={18} /></button>
        <h3 id={`q-h-${id}`}>Câu {no}</h3>
        <div className="seg" role="group" aria-label={`Kiểu câu ${no}`}>
          <button type="button" className={!multi ? "on" : ""} aria-pressed={!multi} onClick={() => onChange(withType(d, "single"))}>Một đáp án đúng</button>
          <button type="button" className={multi ? "on" : ""} aria-pressed={multi} onClick={() => onChange(withType(d, "multi"))}>Nhiều đáp án đúng</button>
        </div>
        <div className="cardtools">
          <button type="button" className="btn sm ghost icononly" onClick={() => onMove(i - 1)} disabled={i === 0} aria-label={`Chuyển câu ${no} lên`} title="Chuyển lên"><Icon name="up" size={16} /></button>
          <button type="button" className="btn sm ghost icononly" onClick={() => onMove(i + 1)} disabled={i === n - 1} aria-label={`Chuyển câu ${no} xuống`} title="Chuyển xuống"><Icon name="down" size={16} /></button>
          <button type="button" className="btn sm ghost icononly" onClick={onDup} disabled={!canDup} aria-label={`Nhân bản câu ${no}`} title="Nhân bản"><Icon name="copy" size={16} /></button>
          <button type="button" className="btn sm ghost icononly danger" onClick={onRemove} aria-label={`Xóa câu ${no}`} title="Xóa câu"><Icon name="trash" size={16} /></button>
        </div>
      </div>

      <label className="field">
        <span className="label">Đề bài <span className="muted small">({d.prompt.length}/500)</span></span>
        <textarea id={`q-prompt-${id}`} className="qprompt" rows={2} maxLength={500} value={d.prompt} onChange={(e) => onChange({ ...d, prompt: e.target.value })} spellCheck={false} placeholder="Nhập câu hỏi. Công thức toán đặt giữa hai dấu $, ví dụ $x^2$" />
      </label>
      {d.prompt.includes("$") ? <p className="mathprev muted" aria-label="Xem trước công thức"><Rich text={d.prompt} /></p> : null}

      <fieldset className="qopts">
        <legend className="label">Phương án <span className="muted small">— {multi ? "tích vào mọi đáp án đúng" : "chọn một đáp án đúng"}; cần từ 2 đến 4 phương án</span></legend>
        {LETTERS.map((L, k) => (
          <div className="optrow" key={L}>
            <input
              type={multi ? "checkbox" : "radio"}
              name={`correct-${id}`}
              className="optpick"
              checked={d.correct.includes(k)}
              onChange={() => onChange(toggleCorrect(d, k))}
              aria-label={`Phương án ${L.toUpperCase()} là đáp án đúng, câu ${no}`}
            />
            <span className="optletter" aria-hidden>{L.toUpperCase()}</span>
            <input
              type="text"
              maxLength={200}
              value={d.options[k]}
              onChange={(e) => onChange({ ...d, options: d.options.map((o, j) => (j === k ? e.target.value : o)) as Draft["options"] })}
              placeholder={k < 2 ? `Phương án ${L.toUpperCase()}` : `Phương án ${L.toUpperCase()} (không bắt buộc)`}
              aria-label={`Phương án ${L.toUpperCase()}, câu ${no}`}
              aria-required={k < 2}
            />
          </div>
        ))}
      </fieldset>

      <div className="fields3">
        <label className="field">
          <span className="label">Thời gian</span>
          <select
            value={kind}
            aria-label={`Thời gian trả lời, câu ${no}`}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "custom") { setCustomTime(true); onChange({ ...d, time: /^\d+$/.test(d.time) ? d.time : "20" }); }
              else { setCustomTime(false); onChange({ ...d, time: v }); }
            }}
          >
            {TIME_PRESETS.map((s) => <option key={s} value={String(s)}>{s} giây</option>)}
            <option value="none">Không giới hạn</option>
            <option value="custom">Khác…</option>
          </select>
          {kind === "custom" ? <input type="text" inputMode="numeric" value={d.time} onChange={(e) => onChange({ ...d, time: e.target.value.trim() })} aria-label={`Số giây, câu ${no}`} placeholder="Số giây (từ 10)" /> : null}
        </label>
        <label className="field">
          <span className="label">Điểm cơ bản (0–{MAX_POINTS})</span>
          <input type="text" inputMode="numeric" value={d.points} onChange={(e) => onChange({ ...d, points: e.target.value.trim() })} aria-label={`Điểm cơ bản, câu ${no}`} />
        </label>
      </div>

      <details className="fold" open={!!d.explanation}>
        <summary>Giải thích đáp án (không bắt buộc)</summary>
        <label className="field">
          <span className="sr-only">Giải thích, câu {no}</span>
          <textarea rows={2} value={d.explanation} onChange={(e) => onChange({ ...d, explanation: e.target.value })} spellCheck={false} placeholder="Hiện cho học sinh sau khi lộ đáp án" />
        </label>
      </details>

      {showIssue ? <p className="error small qissue" role="alert">Câu {no}: {issue}.</p> : null}
    </li>
  );
}

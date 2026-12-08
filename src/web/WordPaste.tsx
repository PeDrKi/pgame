import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./icons";
import { parseWordText, htmlToMarkedText } from "./wordParse";
import { MAX_QUESTIONS } from "./quizImport";
import { MAX_POINTS, TIME_PRESETS, parsedToDrafts, type Draft } from "./formModel";

/**
 * Hộp thoại "Dán từ Word": giảng viên dán nhiều câu hỏi (Word, Google Docs, PDF, Zalo…), xem trước cách đọc rồi thêm vào biểu mẫu.
 * Khi dán từ Word có phương án đúng được tô đậm/gạch chân/tô đỏ, đọc bản HTML của clipboard để giữ dấu đó.
 */
export function WordPaste({ room, onAdd, onClose }: { room: number; onAdd: (ds: Draft[]) => void; onClose: () => void }) {
  const [raw, setRaw] = useState("");
  const [time, setTime] = useState("20");
  const [points, setPoints] = useState("100");
  const [fromFormat, setFromFormat] = useState(false); // đã đọc dấu tô đậm/gạch chân/đỏ từ bản dán
  const panel = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    opener.current = document.activeElement;
    area.current?.focus();
    return () => { (opener.current as HTMLElement | null)?.focus?.(); };
  }, []);

  const parsed = useMemo(() => parseWordText(raw), [raw]);
  const qs = parsed.questions.slice(0, room);
  const cut = parsed.questions.length - qs.length;
  const noAnswer = qs.filter((q) => q.correct.length === 0).length;
  const over4 = qs.filter((q) => q.options.length > 4).length;
  const pts = /^\d+$/.test(points) && Number(points) <= MAX_POINTS ? points : "100";

  const onPaste = (e: ClipboardEvent | React.ClipboardEvent) => {
    const cd = (e as ClipboardEvent).clipboardData;
    const html = cd?.getData("text/html") ?? "";
    if (!html) { setFromFormat(false); return; }
    let marked: string | null = null;
    try { marked = htmlToMarkedText(html); } catch { marked = null; }
    if (!marked) { setFromFormat(false); return; }
    e.preventDefault();
    const el = area.current!;
    const s = el.selectionStart ?? raw.length, t = el.selectionEnd ?? raw.length;
    setRaw(raw.slice(0, s) + marked + raw.slice(t));
    setFromFormat(true);
  };

  const keydown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (e.key === "Tab") { // giữ Tab trong hộp thoại
      const f = [...(panel.current?.querySelectorAll<HTMLElement>("button:not(:disabled), textarea, select, input") ?? [])];
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };

  return (
    <div className="qroverlay" role="dialog" aria-modal="true" aria-labelledby="wp-title" onClick={onClose} onKeyDown={keydown}>
      <div className="qrpanel wppanel" ref={panel} onClick={(e) => e.stopPropagation()}>
        <h2 id="wp-title" className="wp-title">Dán câu hỏi từ Word</h2>
        <p className="muted small wp-help">
          Dán nhiều câu cùng lúc. Mỗi câu gồm đề bài, các phương án <b>A.</b> <b>B.</b> <b>C.</b> <b>D.</b> và đáp án (dòng “Đáp án: B”, hoặc đặt dấu <b>*</b> trước phương án đúng; khi dán từ Word, phương án tô đậm/gạch chân/đỏ cũng được nhận).
        </p>
        <label className="field wp-field">
          <span className="label">Nội dung câu hỏi</span>
          <textarea
            ref={area}
            id="wp-text"
            className="wp-text"
            rows={9}
            value={raw}
            onChange={(e) => { setRaw(e.target.value); if (!e.target.value) setFromFormat(false); }}
            onPaste={onPaste}
            spellCheck={false}
            placeholder={"Câu 1. Thủ đô của Việt Nam là gì?\nA. Huế\nB. Hà Nội\nC. Đà Nẵng\nĐáp án: B\n\nCâu 2. …"}
          />
        </label>
        <div className="wp-opts">
          <label className="field">
            <span className="label">Thời gian mỗi câu</span>
            <select value={time} onChange={(e) => setTime(e.target.value)} aria-label="Thời gian mỗi câu sẽ thêm">
              {TIME_PRESETS.map((s) => <option key={s} value={String(s)}>{s} giây</option>)}
              <option value="none">Không giới hạn</option>
            </select>
          </label>
          <label className="field">
            <span className="label">Điểm cơ bản</span>
            <input type="text" inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value.trim())} aria-label="Điểm cơ bản mỗi câu sẽ thêm" />
          </label>
        </div>

        <div className="wp-result" role="status" aria-live="polite">
          {raw.trim() === "" ? <span className="muted">Chưa có nội dung.</span> : qs.length === 0 ? <span className="error">Chưa đọc được câu nào. Mỗi câu cần đề bài và ít nhất hai phương án A, B.</span> : (
            <span>Đọc được <b>{qs.length}</b> câu{noAnswer ? <> · <span className="warn">{noAnswer} câu chưa có đáp án (sửa sau khi thêm)</span></> : null}{fromFormat ? " · đã nhận phương án đúng từ định dạng chữ" : ""}</span>
          )}
          {cut > 0 ? <div className="warn small">Chỉ thêm được {room} câu nữa (tối đa {MAX_QUESTIONS}); {cut} câu cuối bị bỏ.</div> : null}
          {over4 ? <div className="warn small">{over4} câu có hơn 4 phương án: chỉ giữ 4 phương án đầu.</div> : null}
          {parsed.warnings.map((w, i) => <div key={i} className="warn small">{w}</div>)}
        </div>

        {qs.length ? (
          <ol className="wp-list" aria-label="Xem trước các câu đọc được">
            {qs.map((q, i) => (
              <li key={i}>
                <div className="wp-q"><b>Câu {i + 1}.</b> {q.prompt}</div>
                <ul className="wp-o">
                  {q.options.slice(0, 4).map((o, k) => (
                    <li key={k} className={q.correct.includes(k) ? "ok" : ""}>
                      <span aria-hidden>{q.correct.includes(k) ? "✓ " : ""}{"ABCD"[k]}. </span>
                      <span className="sr-only">Phương án {"ABCD"[k]}{q.correct.includes(k) ? " (đúng)" : ""}: </span>{o}
                    </li>
                  ))}
                </ul>
                {q.correct.length === 0 ? <div className="warn small">Chưa có đáp án.</div> : null}
                {q.notes.filter((n) => !/chưa thấy đáp án|phương án, chỉ giữ 4/i.test(n)).map((n, k) => <div key={k} className="warn small">{n}</div>)}
              </li>
            ))}
          </ol>
        ) : null}

        <div className="row wp-foot">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button type="button" className="btn primary" disabled={qs.length === 0} onClick={() => onAdd(parsedToDrafts(qs, { time, points: pts }))}>
            <Icon name="plus" size={16} /> Thêm {qs.length ? `${qs.length} câu` : "vào biểu mẫu"}
          </button>
        </div>
      </div>
    </div>
  );
}

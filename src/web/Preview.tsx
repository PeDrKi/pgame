import { useEffect, useRef, useState } from "react";
import { comboOf, useHotkeys } from "./hotkeys";
import { Rich } from "./Math";
import { Options, styleAt } from "./ui";
import { computeScore, judge } from "../shared/scoring";
import type { QuizQuestion } from "./quizImport";

interface Res { answered: boolean; correct: boolean; picked: string[]; points: number; base: number; timeBonus: number; streakBonus: number; streak: number }

const KEY_INDEX: Record<string, number> = { a: 0, b: 1, c: 2, d: 3, "1": 0, "2": 1, "3": 2, "4": 3 };

/**
 * Chạy thử đề: giảng viên làm thử như học sinh ngay trên máy mình. Chạy hoàn toàn trong trình duyệt,
 * không tạo phòng, không gọi máy chủ, không ghi gì vào kho/báo cáo nên không tốn hạn mức của Cloudflare.
 * Thứ tự câu và đáp án giữ như trong đề (khi chơi thật có thể bị đảo theo cài đặt phòng).
 */
export function Preview({ title, questions, onClose }: { title: string; questions: QuizQuestion[]; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [res, setRes] = useState<(Res | null)[]>(() => questions.map(() => null));
  const [ended, setEnded] = useState(false);
  const [timed, setTimed] = useState(false);
  const [peek, setPeek] = useState(false);
  const [, setTick] = useState(0);
  const start = useRef(performance.now());
  const q = questions[i];
  const r = res[i];
  const total = questions.length;
  const limit = timed && q?.timeLimitSec ? q.timeLimitSec : null;

  const streakBefore = (idx: number) => { let s = 0; for (let k = idx - 1; k >= 0 && res[k]?.correct; k--) s++; return s; };
  const score = res.reduce((a, x) => a + (x?.points ?? 0), 0);
  const nCorrect = res.filter((x) => x?.correct).length;

  useEffect(() => { start.current = performance.now(); setPicked([]); }, [i]);

  const finish = (ids: string[]) => {
    if (!q || res[i]) return;
    const isCorrect = ids.length > 0 && judge(ids, q.correct);
    const sc = ids.length ? computeScore({ isCorrect, basePoints: q.points, timeLimitMs: limit ? limit * 1000 : null, elapsedMs: performance.now() - start.current, streakBefore: streakBefore(i), timeBonus: true, streakBonus: true }) : null;
    const correct = !!sc && sc.accepted && isCorrect;
    setRes((cur) => cur.map((x, k) => (k === i ? { answered: ids.length > 0, correct, picked: ids, points: sc?.points ?? 0, base: sc?.base ?? 0, timeBonus: sc?.timeBonus ?? 0, streakBonus: sc?.streakBonus ?? 0, streak: correct ? streakBefore(i) + 1 : 0 } : x)));
  };

  // đếm ngược khi chọn "Tính giờ như thật"; hết giờ thì chốt câu là chưa trả lời
  useEffect(() => {
    if (!limit || r || ended) return;
    const t = setInterval(() => {
      setTick((n) => n + 1);
      if (performance.now() - start.current >= limit * 1000) finish([]);
    }, 200);
    return () => clearInterval(t);
  });
  const left = limit && !r ? Math.max(0, Math.ceil(limit - (performance.now() - start.current) / 1000)) : null;

  const go = (d: number) => { const n = i + d; if (n >= 0 && n < total) setI(n); };
  const next = () => { if (i + 1 >= total) setEnded(true); else go(1); };
  const restart = () => { setRes(questions.map(() => null)); setI(0); setEnded(false); setPicked([]); start.current = performance.now(); };
  const pick = (id: string) => {
    if (r || !q) return;
    if (q.type === "multi") setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
    else { setPicked([id]); finish([id]); }
  };

  useHotkeys({ esc: () => onClose() });
  // Phím riêng của màn chạy thử (hộp thoại đang mở nên phím tắt chung bị khóa): A-D/1-4 chọn, Enter gửi/tiếp, Space tiếp, ←/→ chuyển câu
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.repeat || e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); if (!ended) go(-1); return; }
    if (e.key === "ArrowRight") { e.preventDefault(); if (!ended && i + 1 < total) go(1); return; }
    const c = comboOf(e)?.replace(/^shift\+/, "") ?? null;
    if (!c || ended || !q) return;
    const el = e.target as HTMLElement | null;
    const isCheck = !!el?.matches?.("input[type=checkbox]");
    const enterBlocked = !!el?.closest?.("button, a[href], select, textarea, summary") || (el?.tagName === "INPUT" && !isCheck);
    const spaceBlocked = enterBlocked || isCheck; // Space trên ô tích là để bật/tắt ô đó
    if (c in KEY_INDEX) { const o = q.options[KEY_INDEX[c]]; if (o && !r) { e.preventDefault(); pick(o.id); } return; }
    if ((c === "enter" && !enterBlocked) || (c === "space" && !spaceBlocked)) {
      e.preventDefault();
      if (r) next();
      else if (q.type === "multi" && c === "enter" && picked.length) finish(picked);
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const correctBlock = q ? (
    <div className="card correctcard">
      <div className="muted">Đáp án đúng</div>
      {q.options.map((o, k) => ({ o, k })).filter(({ o }) => q.correct.includes(o.id)).map(({ o, k }) => (
        <div className="ok" key={o.id}>
          <span className="shape" style={{ background: styleAt(k).color }} aria-hidden>{styleAt(k).shape}</span>
          <span><Rich text={o.text} /></span>
        </div>
      ))}
    </div>
  ) : null;

  return (
    <div className="previewov" role="dialog" aria-modal="true" aria-label={`Chạy thử đề ${title}`}>
      <div className="pvbox">
        <div className="pvbar">
          <span className="chip warnchip">Chạy thử</span>
          <strong className="pvtitle">{title}</strong>
          <button className="btn sm" onClick={onClose} aria-label="Đóng chạy thử">Đóng (Esc)</button>
        </div>
        <p className="muted small pvnote">Bạn đang làm thử như học sinh. Không tạo phòng, không lưu kết quả và không tốn hạn mức. Thứ tự câu và đáp án giữ như trong đề; khi chơi thật có thể bị đảo theo cài đặt.</p>
        <div className="pvopts">
          <label className="check inline"><input type="checkbox" checked={timed} onChange={(e) => { setTimed(e.target.checked); start.current = performance.now(); }} /> <span>Tính giờ như thật</span></label>
          <label className="check inline"><input type="checkbox" checked={peek} onChange={(e) => setPeek(e.target.checked)} /> <span>Hiện đáp án đúng (kiểm tra đề)</span></label>
        </div>

        {ended ? (
          <div className="pvend">
            <h2 style={{ textAlign: "center", margin: 0 }}>Hết bài chạy thử</h2>
            <div className="card" style={{ textAlign: "center" }}>
              <div className="muted">Điểm (có thưởng thời gian và chuỗi như thật)</div>
              <div className="bignum">{score}</div>
              <p style={{ fontSize: 20, fontWeight: 700 }}>Đúng {nCorrect}/{total} câu</p>
              {res.some((x) => !x) ? <p className="muted small">{res.filter((x) => !x).length} câu bạn đã bỏ qua.</p> : null}
            </div>
            {questions.some((_, k) => !res[k]?.correct) ? (
              <div className="card">
                <div className="muted" style={{ marginBottom: 6 }}>Câu chưa đúng hoặc chưa làm</div>
                <ol className="pvwrong">
                  {questions.map((qq, k) => (res[k]?.correct ? null : (
                    <li key={k}>
                      <button className="linkish" onClick={() => { setEnded(false); setI(k); }}>Câu {k + 1}</button>
                      <span><Rich text={qq.prompt} /></span>
                    </li>
                  )))}
                </ol>
              </div>
            ) : <p className="verdict ok" style={{ textAlign: "center", fontSize: 24 }}>Đúng hết các câu 🎉</p>}
            <div className="row" style={{ justifyContent: "center", gap: 8 }}>
              <button className="btn" onClick={restart}>Làm lại từ đầu</button>
              <button className="btn primary" onClick={onClose}>Đóng</button>
            </div>
          </div>
        ) : q ? (
          <>
            <div className="row spread qbar">
              <span className="muted">Câu {i + 1}/{total}{res.filter(Boolean).length ? ` · ${score} điểm` : ""}</span>
              {left !== null ? <div className={`timer ${left <= 5 ? "urgent" : ""}`} aria-live="off">{left}</div> : <div className="timer" title="Không tính giờ" aria-label="Không tính giờ">∞</div>}
            </div>
            <h2 className="prompt" style={{ fontSize: 24 }}><Rich text={q.prompt} /></h2>
            {q.type === "multi" && !r ? <p className="muted">Chọn tất cả đáp án đúng rồi bấm Gửi.</p> : null}
            <Options options={q.options} selected={r ? r.picked : picked} disabled={!!r} onPick={pick} />
            {!r && peek ? correctBlock : null}

            {r ? (
              <>
                <div className="card" style={{ textAlign: "center" }}>
                  <div className={`verdict ${r.correct ? "ok" : "no"}`}>{r.correct ? "Đúng!" : r.answered ? "Chưa đúng" : "Hết giờ"}</div>
                  <div className="bignum">+{r.points}</div>
                  {r.correct ? (
                    <table className="breakdown"><tbody>
                      <tr><td>Điểm cơ bản</td><td>+{r.base}</td></tr>
                      <tr><td>Thưởng thời gian{limit ? "" : " (chỉ khi bật tính giờ)"}</td><td>+{r.timeBonus}</td></tr>
                      <tr><td>Thưởng chuỗi đúng ({r.streak} liên tiếp)</td><td>+{r.streakBonus}</td></tr>
                    </tbody></table>
                  ) : null}
                </div>
                {correctBlock}
                {q.explanation ? <div className="card"><div className="muted">Giải thích</div><Rich text={q.explanation} /></div> : <p className="muted small">Câu này chưa có phần giải thích.</p>}
              </>
            ) : null}

            <div className="stickybar pvnav">
              <button className="btn" disabled={i === 0} onClick={() => go(-1)}>← Câu trước</button>
              {q.type === "multi" && !r ? <button className="btn primary big" disabled={picked.length === 0} onClick={() => finish(picked)}>Gửi</button> : null}
              {r || q.type !== "multi" ? <button className={r ? "btn primary big" : "btn ghost"} onClick={r ? next : () => (i + 1 < total ? go(1) : setEnded(true))}>{r ? (i + 1 >= total ? "Xem kết quả" : "Câu tiếp →") : i + 1 >= total ? "Kết thúc" : "Bỏ qua →"}</button> : null}
              {q.type === "multi" && !r ? <button className="btn ghost" onClick={() => (i + 1 < total ? go(1) : setEnded(true))}>{i + 1 >= total ? "Kết thúc" : "Bỏ qua →"}</button> : null}
            </div>
            <p className="muted small pvkeys">Phím: A–D hoặc 1–4 để chọn · Enter gửi / câu tiếp · Space câu tiếp · ← → chuyển câu · Esc đóng</p>
          </>
        ) : null}
      </div>
    </div>
  );
}

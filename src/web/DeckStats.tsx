import { fmtDuration } from "../shared/duration";
import { useEffect, useState } from "react";
import { api } from "./api";
import { Rich } from "./Math";
import { useHotkeys } from "./hotkeys";
import type { DeckStats as Data } from "../shared/stats";

const fmt = (t: number) => new Date(t).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
const tone = (p: number | null) => (p === null ? "" : p < 40 ? "bad" : p < 70 ? "mid" : "good");
const TOP = 5;

/** Hộp thoại thống kê một đề: số buổi đã chơi, tỉ lệ đúng, xu hướng qua các buổi và các câu khó nhất (từ báo cáo các buổi cũ). */
export function DeckStats({ hostKey, id, title, onClose }: { hostKey: string; id: string; title: string; onClose: () => void }) {
  const [d, setD] = useState<(Data & { truncated?: boolean }) | null>(null);
  const [err, setErr] = useState("");
  const [all, setAll] = useState(false);
  useHotkeys({ esc: () => onClose() });
  useEffect(() => {
    let off = false;
    api<Data & { truncated?: boolean }>(`/api/quizzes/${id}/stats`, hostKey).then((r) => !off && setD(r), (e) => !off && setErr(e.message || "Không tải được thống kê."));
    return () => { off = true; };
  }, [id, hostKey]);

  const qs = d ? (all ? d.questions : d.questions.slice(0, TOP)) : [];
  return (
    <div className="qroverlay" role="dialog" aria-modal="true" aria-label={`Thống kê đề ${title}`} onClick={onClose}>
      <div className="qrpanel hkpanel deckstats" onClick={(e) => e.stopPropagation()}>
        <h2>Thống kê: {title}</h2>
        {err ? <p className="error" role="alert">{err}</p> : null}
        {!d && !err ? <p className="muted" aria-busy="true">Đang tính…</p> : null}
        {d && d.sessions === 0 ? (
          <p className="muted">Đề này chưa có buổi chơi nào được lưu. Thống kê hiện sau khi một buổi kết thúc, với điều kiện phòng được tạo từ đề trong kho (nút "Tạo phòng" ở kho hoặc "Lưu và tạo phòng"; "Chỉ tạo phòng" thì buổi không gắn với đề).</p>
        ) : null}
        {d && d.sessions > 0 ? (
          <>
            <div className="stats">
              <div className="stat"><div className="stat-n">{d.sessions}</div><div className="muted">buổi đã chơi</div></div>
              <div className="stat"><div className="stat-n">{d.players}</div><div className="muted">lượt người chơi</div></div>
              <div className="stat"><div className="stat-n">{d.avgPct === null ? "–" : `${d.avgPct}%`}</div><div className="muted">tỉ lệ đúng chung</div></div>
              <div className="stat"><div className="stat-n">{d.avgScore ?? "–"}</div><div className="muted">điểm trung bình</div></div>
              <div className="stat"><div className="stat-n">{d.avgTimeMs === null ? "–" : fmtDuration(d.avgTimeMs)}</div><div className="muted">thời gian hoàn thành TB</div></div>
            </div>
            {d.lastAt ? <p className="muted small">Lần chơi gần nhất: {fmt(d.lastAt)}.</p> : null}

            <h3>Tỉ lệ đúng qua các buổi</h3>
            <ol className="trend" aria-label="Tỉ lệ đúng qua các buổi, cũ đến mới">
              {d.trend.map((t) => (
                <li key={t.id}>
                  <span className="muted small">{fmt(t.at)} · {t.players} người</span>
                  <span className="pctbar" role="img" aria-label={t.pct === null ? "chưa có dữ liệu" : `${t.pct}%`}><i className={tone(t.pct)} style={{ width: `${t.pct ?? 0}%` }} /></span>
                  <strong>{t.pct === null ? "–" : `${t.pct}%`}</strong>
                </li>
              ))}
            </ol>

            <h3>{all ? "Mọi câu, từ khó đến dễ" : "Câu khó nhất"}</h3>
            <ol className="hardq">
              {qs.map((q) => (
                <li key={q.prompt}>
                  <div className="hardq-top">
                    <span className="hardq-prompt"><Rich text={q.prompt} /></span>
                    <strong className={`pcttag ${tone(q.pct)}`}>{q.pct}%</strong>
                  </div>
                  <span className="pctbar" aria-hidden><i className={tone(q.pct)} style={{ width: `${q.pct}%` }} /></span>
                  <span className="muted small">{q.correct}/{q.attempts} lượt đúng · {q.sessions} buổi{q.avgSec !== null ? ` · trả lời trung bình ${q.avgSec} giây` : ""}</span>
                </li>
              ))}
            </ol>
            {d.questions.length > TOP ? <button className="btn sm" onClick={() => setAll(!all)}>{all ? "Chỉ hiện câu khó nhất" : `Xem cả ${d.questions.length} câu`}</button> : null}
            <p className="muted small">
              Tính từ {d.truncated ? "20 buổi gần nhất" : "các buổi đã lưu"} của đề này; câu chưa trả lời được tính là chưa đúng. Các câu được gộp theo nội dung câu hỏi nên câu đã sửa chữ được tính như câu mới. Xóa báo cáo của buổi nào thì buổi đó không còn trong thống kê.
            </p>
          </>
        ) : null}
        <button className="btn primary" onClick={onClose}>Đóng (Esc)</button>
      </div>
    </div>
  );
}

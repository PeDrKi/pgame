import { fmtDuration } from "../shared/duration";
import { useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { downloadBytes } from "./download";
import { buildXlsx, XLSX_MIME, type Cell } from "../shared/xlsxWrite";
import type { SummaryRow, SummarySession } from "../shared/summary";

interface Data { sessions: SummarySession[]; students: SummaryRow[] }
export interface DeckOption { id: string; title: string }

const fmtDay = (t: number) => new Date(t).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "2-digit" });

/** Sheet Excel: mỗi sinh viên một dòng, mỗi buổi một cột (buổi vắng để trống để lọc/tính trong Excel). Sắp buổi cũ → mới cho dễ đọc. */
export function summaryToXlsx(d: Data): Uint8Array {
  const ses = [...d.sessions].reverse();
  const head: Cell[] = ["MSSV", "Họ và tên", "Số buổi tham gia", "Số buổi vắng", "Tổng điểm", "Điểm trung bình", "Tỉ lệ đúng (%)", "Tổng thời gian (giây)", ...ses.map((s) => `${s.title} (${fmtDay(s.finishedAt)})`)];
  const rows: Cell[][] = [head, ...d.students.map((r) => [r.sid, r.name, r.attended, r.missed, r.total, r.avg, r.pctCorrect, Math.round(r.totalTimeMs / 100) / 10, ...ses.map((s) => r.scores[s.id] ?? null)])];
  return buildXlsx([{ name: "Theo sinh viên", rows }]);
}

export function StudentSummary(props: { hostKey: string; decks: DeckOption[] }) {
  const [quizId, setQuizId] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    let off = false;
    setData(null); setErr("");
    api<Data>(`/api/students/summary${quizId ? `?quizId=${encodeURIComponent(quizId)}` : ""}`, props.hostKey).then((r) => { if (!off) setData(r); }, (e) => { if (!off) { setData({ sessions: [], students: [] }); setErr((e as Error).message); } });
    return () => { off = true; };
  }, [props.hostKey, quizId]);

  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (data?.students ?? []).filter((r) => !k || r.sid.toLowerCase().includes(k) || r.name.toLowerCase().includes(k));
  }, [data, q]);
  const ses = data ? [...data.sessions].reverse() : [];

  return (
    <section className="panel" aria-labelledby="sum-h">
      <div className="panel-head">
        <h2 id="sum-h">Điểm theo sinh viên</h2>
        <span className="muted">Gộp theo MSSV qua các buổi (tối đa 30 buổi gần nhất)</span>
      </div>
      <div className="sumtools">
        <label className="field" style={{ margin: 0 }}>
          <span className="muted small">Lọc theo đề</span>
          <select value={quizId} onChange={(e) => setQuizId(e.target.value)} aria-label="Lọc theo đề">
            <option value="">Tất cả các buổi</option>
            {props.decks.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
        </label>
        <label className="search" style={{ margin: 0 }}>
          <input type="search" placeholder="Tìm MSSV hoặc họ tên…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm sinh viên" />
        </label>
        <button className="btn primary" disabled={!data || data.students.length === 0} onClick={() => data && downloadBytes(`diem-theo-sinh-vien.xlsx`, summaryToXlsx(data), XLSX_MIME)}>Tải Excel</button>
      </div>
      {err ? <p className="error" role="alert">{err}</p> : null}
      {data === null ? <div className="skeleton" aria-busy="true">Đang tải…</div> : null}
      {data && data.students.length === 0 && !err ? <p className="muted">Chưa có buổi nào có mã sinh viên để gộp. Các buổi đã ẩn danh không được tính.</p> : null}
      {data && data.students.length > 0 ? (
        <>
          <p className="muted small" role="status">{shown.length}/{data.students.length} sinh viên · {data.sessions.length} buổi. Ô trống nghĩa là vắng buổi đó.</p>
          <div className="tablewrap"><table className="table">
            <caption className="sr-only">Điểm từng sinh viên qua các buổi</caption>
            <thead><tr><th>MSSV</th><th>Họ và tên</th><th className="num">Tham gia</th><th className="num">Tổng</th><th className="num">TB</th><th className="num">Đúng</th><th className="num">Thời gian</th>{ses.map((s) => <th key={s.id} className="num" title={s.title}>{fmtDay(s.finishedAt)}</th>)}</tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.sid}>
                  <td className="sidcell">{r.sid}</td><td><strong>{r.name}</strong></td>
                  <td className="num">{r.attended}/{data.sessions.length}</td><td className="num">{r.total}</td><td className="num">{r.avg}</td><td className="num">{r.pctCorrect === null ? "–" : `${r.pctCorrect}%`}</td><td className="num">{fmtDuration(r.totalTimeMs)}</td>
                  {ses.map((s) => <td key={s.id} className="num">{r.scores[s.id] ?? "–"}</td>)}
                </tr>
              ))}
            </tbody>
          </table></div>
        </>
      ) : null}
    </section>
  );
}

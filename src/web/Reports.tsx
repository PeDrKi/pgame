import { useEffect, useState } from "react";
import { api } from "./api";
import { Icon } from "./icons";
import { Rich } from "./Math";
import { downloadBytes, safeFile } from "./download";
import { reportToXlsx } from "./reportXlsx";
import { XLSX_MIME } from "../shared/xlsxWrite";

interface SessionRow { id: string; title: string; pin: string; finished_at: number; played_count: number; question_count: number; player_count: number; avg_score: number | null }
interface Answer { r: string[]; c: number; ms: number; p: number }
export interface Report {
  session: { id: string; title: string; pin: string; startedAt: number | null; finishedAt: number; playedCount: number; questionCount: number; playerCount: number; mode?: string; shuffleQuestions?: boolean; shuffleOptions?: boolean; trackAway?: boolean; shield?: boolean; autoNext?: number; reveal?: string };
  players: { rank: number; name: string; studentId: string; nickname: string; score: number; timeSec: number; correctCount: number; bestStreak: number; unanswered: number; awayCount?: number; awaySec?: number; awayQs?: number[]; fastCount?: number; shotCount?: number; offCount?: number; offSec?: number; answers: (Answer | null)[] }[];
  questions: { position: number; prompt: string; options: { id: string; text: string }[]; correct: string[]; answered: number; unanswered: number; correctCount: number; pctCorrect: number; avgSec: number | null; optionCounts: Record<string, number> }[];
}

const fmt = (t: number) => new Date(t).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
const medal = (r: number) => (r === 1 ? "🥇" : r === 2 ? "🥈" : r === 3 ? "🥉" : String(r));
/** Có tín hiệu đáng xem lại: rời màn hình từ 3 lần, từ 3 câu đúng trong dưới 1 giây, hoặc có bấm phím chụp màn hình. Chỉ là gợi ý, không phải bằng chứng. */
const suspect = (p: { awayCount?: number; fastCount?: number; shotCount?: number }) => (p.awayCount ?? 0) >= 3 || (p.fastCount ?? 0) >= 3 || (p.shotCount ?? 0) >= 1;
const cell = (v: string | number) => { const s = String(v); return /[",;\t\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** CSV mở được trong Excel (có BOM): mỗi người một dòng, mỗi câu một cột (đáp án đã chọn, đúng/sai). */
export function reportToCsv(r: Report): string {
  const head = ["Hạng", "Họ và tên", "MSSV", "Biệt danh", "Điểm", "Tổng thời gian (giây)", "Số câu đúng", "Chuỗi đúng dài nhất", "Số lần rời màn hình", "Tổng giây rời màn hình", "Số câu đúng dưới 1 giây", "Số lần bấm phím chụp màn hình", "Số lần mất kết nối", "Tổng giây mất kết nối", ...r.questions.map((q) => `Câu ${q.position + 1}`)];
  const rows = r.players.map((p) => [
    p.rank, p.name, p.studentId, p.nickname, p.score, p.timeSec, p.correctCount, p.bestStreak, p.awayCount ?? 0, p.awaySec ?? 0, p.fastCount ?? 0, p.shotCount ?? 0, p.offCount ?? 0, p.offSec ?? 0,
    ...r.questions.map((q) => { const a = p.answers[q.position]; return a ? `${a.r.map((x) => x.toUpperCase()).join("|")} (${a.c ? "đúng" : "sai"}, ${a.p}đ)` : "không trả lời"; }),
  ]);
  return "﻿" + [head, ...rows].map((x) => x.map(cell).join(",")).join("\r\n") + "\r\n";
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Reports(props: { hostKey: string }) {
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [open, setOpen] = useState<Report | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");

  const load = () => {
    setErr("");
    api<{ sessions: SessionRow[] }>("/api/sessions", props.hostKey).then((r) => setRows(r.sessions), (e) => { setRows([]); setErr(e.message); });
  };
  useEffect(load, [props.hostKey]);

  async function show(id: string) {
    setBusy(true); setErr("");
    try { setOpen(await api<Report>(`/api/sessions/${id}`, props.hostKey)); window.scrollTo({ top: 0 }); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  async function del(r: { id: string; title: string }) {
    if (!confirm(`Xóa báo cáo "${r.title}"? Không khôi phục được.`)) return;
    try { await api(`/api/sessions/${r.id}`, props.hostKey, { method: "DELETE" }); setOpen(null); load(); } catch (e) { setErr((e as Error).message); }
  }

  if (open) {
    const s = open.session;
    const avg = open.players.length ? Math.round(open.players.reduce((a, p) => a + p.score, 0) / open.players.length) : 0;
    const hardest = [...open.questions].sort((a, b) => a.pctCorrect - b.pctCorrect)[0];
    const totalAns = open.questions.reduce((a, x) => a + x.answered + x.unanswered, 0);
    const totalOk = open.questions.reduce((a, x) => a + x.correctCount, 0);
    const pct = totalAns ? Math.round((100 * totalOk) / totalAns) : 0;
    return (
      <>
        <div className="phead">
          <div className="row" style={{ gap: 10 }}>
            <button className="btn sm ghost" onClick={() => setOpen(null)}><Icon name="back" size={18} /> Báo cáo</button>
            <div>
              <h1>{s.title}</h1>
              <p className="muted">{fmt(s.finishedAt)} · PIN {s.pin}</p>
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary" onClick={() => downloadBytes(`${safeFile(s.title)}-${s.pin}.xlsx`, reportToXlsx(open), XLSX_MIME)} title="File Excel có 5 sheet: tổng quan, xếp hạng, theo câu hỏi, đáp án đã chọn, điểm từng câu"><Icon name="download" size={18} /> Tải Excel</button>
            <button className="btn" onClick={() => download(`bao-cao-${s.pin}.csv`, reportToCsv(open))} title="Bảng điểm dạng CSV (một sheet)"><Icon name="download" size={18} /> CSV</button>
            <button className="btn ghost danger" onClick={() => del({ id: s.id, title: s.title })} aria-label="Xóa báo cáo" title="Xóa báo cáo"><Icon name="trash" size={18} /></button>
          </div>
        </div>

        <div className="stats">
          <div className="stat"><div className="stat-n">{s.playerCount}</div><div className="muted">người chơi</div></div>
          <div className="stat"><div className="stat-n">{s.playedCount}/{s.questionCount}</div><div className="muted">câu đã chơi</div></div>
          <div className="stat"><div className="stat-n">{avg}</div><div className="muted">điểm trung bình</div></div>
          <div className="stat"><div className="stat-n">{pct}%</div><div className="muted">tỉ lệ đúng chung</div></div>
        </div>
        {s.shuffleQuestions || s.shuffleOptions || s.trackAway || s.shield || s.autoNext || (s.reveal && s.reveal !== "now") ? (
          <div className="chips">
            {s.shuffleQuestions ? <span className="chip">Đã đảo câu hỏi</span> : null}
            {s.shuffleOptions ? <span className="chip">Đã đảo đáp án</span> : null}
            {s.trackAway ? <span className="chip">Có theo dõi rời màn hình</span> : null}
            {s.shield ? <span className="chip">Có hạn chế chụp màn hình</span> : null}
            {s.autoNext ? <span className="chip">Tự chuyển câu sau {s.autoNext} giây</span> : null}
            {s.reveal === "end" ? <span className="chip">Đáp án chỉ hiện khi học sinh làm xong</span> : null}
            {s.reveal === "never" ? <span className="chip">Không hiện đáp án cho học sinh</span> : null}
          </div>
        ) : null}
        {open.players.some(suspect) ? (
          <p className="callout">
            <strong>{open.players.filter(suspect).length} học sinh có tín hiệu nên xem lại</strong> (đánh dấu ⚠ ở bảng điểm). Đây chỉ là gợi ý: mất kết nối, thông báo điện thoại hoặc em trả lời nhanh thật cũng có thể gây ra tín hiệu này.
          </p>
        ) : null}
        {hardest ? <p className="callout">Câu khó nhất: <strong>câu {hardest.position + 1}</strong>, chỉ {hardest.pctCorrect}% trả lời đúng.</p> : null}

        <section className="panel" style={{ overflowX: "auto" }}>
          <div className="panel-head"><h2>Bảng điểm</h2><span className="muted">Xếp theo điểm, bằng điểm thì ai nhanh hơn xếp trên</span></div>
          <div className="tablewrap"><table className="table">
            <thead><tr><th>Hạng</th><th>Họ và tên</th><th>MSSV</th><th>Biệt danh</th><th className="num">Điểm</th><th className="num">Thời gian</th><th className="num">Đúng</th><th className="num">Bỏ qua</th>{s.trackAway ? <th className="num" title="Số lần rời màn hình làm bài (tổng thời gian)">Rời màn hình</th> : null}<th className="num" title="Số câu trả lời đúng trong dưới 1 giây">Quá nhanh</th>{s.shield ? <th className="num" title="Số lần bấm phím chụp màn hình hoặc in trang khi xem câu hỏi">Chụp ảnh</th> : null}{s.mode === "self" ? <th className="num" title="Số lần mất kết nối khi đang làm bài (thường do mạng yếu); thời gian đã được bù">Mất mạng</th> : null}</tr></thead>
            <tbody>
              {open.players.map((p) => (
                <tr key={p.rank + p.name + p.studentId} className={suspect(p) ? "suspect" : ""}>
                  <td className="rank">{medal(p.rank)}</td><td><strong>{p.name}</strong></td><td className="sidcell">{p.studentId || "–"}</td><td className="muted">{p.nickname || "–"}</td><td className="num">{p.score}</td><td className="num">{p.timeSec} giây</td><td className="num">{p.correctCount}/{s.playedCount}</td><td className="num">{p.unanswered}</td>
                  {s.trackAway ? <td className="num">{p.awayCount ? <span className={(p.awayCount ?? 0) >= 3 ? "flag" : ""} title={`Ở các câu: ${(p.awayQs ?? []).join(", ")}`}>{p.awayCount} lần ({p.awaySec} giây)</span> : "–"}</td> : null}
                  <td className="num">{p.fastCount ? <span className={(p.fastCount ?? 0) >= 3 ? "flag" : ""}>{p.fastCount}</span> : "–"}</td>
                  {s.shield ? <td className="num">{p.shotCount ? <span className="flag">{p.shotCount}</span> : "–"}</td> : null}
                  {s.mode === "self" ? <td className="num">{p.offCount ? <span title={`${p.offSec} giây`}>{p.offCount} ({p.offSec}s)</span> : "–"}</td> : null}
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Theo từng câu</h2></div>
          <ol className="qreport">
            {open.questions.map((x) => (
              <li key={x.position}>
                <strong><Rich text={x.prompt} /></strong>
                <div className="bar" aria-label={`${x.pctCorrect}% đúng`}><span className={x.pctCorrect < 50 ? "low" : ""} style={{ width: `${x.pctCorrect}%` }} /></div>
                <div className="muted">
                  {x.pctCorrect}% đúng ({x.correctCount}/{x.answered + x.unanswered}) · {x.unanswered} không trả lời{x.avgSec !== null ? ` · trung bình ${x.avgSec} giây` : ""}
                </div>
                <div className="optcounts">
                  {x.options.map((o) => (
                    <span key={o.id} className={x.correct.includes(o.id) ? "ok" : ""}>
                      {o.id.toUpperCase()}. <Rich text={o.text} />: {x.optionCounts[o.id] ?? 0}{x.correct.includes(o.id) ? " ✓" : ""}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </>
    );
  }

  const shown = (rows ?? []).filter((r) => !q.trim() || r.title.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <div className="phead">
        <div>
          <h1>Báo cáo</h1>
          <p className="muted">Kết quả các buổi đã chơi. Báo cáo tự lưu khi buổi chơi kết thúc.</p>
        </div>
      </div>

      {rows && rows.length > 4 ? (
        <label className="search">
          <Icon name="search" size={18} />
          <input type="search" placeholder="Tìm theo tên buổi chơi…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm báo cáo" />
        </label>
      ) : null}
      {err ? <p className="error" role="alert">{err}</p> : null}
      {rows === null ? <div className="skeleton" aria-busy="true">Đang tải…</div> : null}
      {rows && rows.length === 0 && !err ? (
        <div className="empty">
          <div className="empty-icon"><Icon name="chart" size={32} /></div>
          <h2>Chưa có buổi chơi nào được lưu</h2>
          <p className="muted">Báo cáo xuất hiện sau khi một buổi chơi kết thúc.</p>
        </div>
      ) : null}
      <ul className="cards">
        {shown.map((r) => (
          <li key={r.id} className="qitem">
            <div className="qitem-main">
              <div className="qitem-title">{r.title}</div>
              <div className="chips">
                <span className="chip"><Icon name="clock" size={14} /> {fmt(r.finished_at)}</span>
                <span className="chip"><Icon name="users" size={14} /> {r.player_count} người</span>
                <span className="chip">{r.played_count}/{r.question_count} câu</span>
                <span className="chip">TB {r.avg_score ?? 0} điểm</span>
              </div>
            </div>
            <div className="qitem-actions">
              <button className="btn sm primary" disabled={busy} onClick={() => show(r.id)}>Xem báo cáo</button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

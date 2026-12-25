import { fmtDuration } from "../shared/duration";
import { useMemo, useState, type CSSProperties } from "react";
import { Rich } from "./Math";
import { personLabel, Who } from "./ui";

export interface DashRow {
  id: string;
  nick: string;
  name?: string;
  sid?: string;
  alias?: string;
  connected: boolean;
  q: number; // câu đang làm (bắt đầu từ 0, -1 = chưa được giao)
  completed: number; // số câu đã xong
  answered: number; // số câu đã trả lời
  correct: number;
  score: number;
  timeMs: number;
  streak: number;
  away: number; // số lần rời màn hình làm bài
  awaySec: number;
  fast: number; // số câu đúng trong dưới 1 giây
  shots: number; // số lần bấm phím chụp màn hình / in trang
  offN: number; // số lần mất kết nối từ 2 giây trở lên khi đang làm bài
  offSec: number; // tổng thời gian mất kết nối
  stage: "waiting" | "answering" | "review" | "done";
}
export interface Dash {
  total: number;
  rows: DashRow[];
  perQ: { answered: number; correct: number }[];
  finished: number;
  count: number;
  connected: number;
}

type SortKey = "score" | "progress" | "name";

const stageText = (r: DashRow, total: number) =>
  r.stage === "done" ? "Hoàn thành" : r.stage === "waiting" ? "Chưa bắt đầu" : r.stage === "review" ? `Xem kết quả câu ${r.q + 1}/${total}` : `Đang làm câu ${r.q + 1}/${total}`;

/** Bảng theo dõi quá trình làm bài của cả lớp (chế độ học sinh tự làm). Cập nhật khoảng mỗi giây một lần. */
export function Dashboard(props: { d: Dash; prompts: string[]; online: boolean; onKick: (r: DashRow) => void }) {
  const { d } = props;
  const [sort, setSort] = useState<SortKey>("score");
  // Giảng viên bật/tắt phần thống kê từng câu (ví dụ khi chiếu màn hình); nhớ lựa chọn trong trình duyệt này
  const [showPerQ, setShowPerQ] = useState<boolean>(() => { try { return localStorage.getItem("pgame.dash.perq") !== "0"; } catch { return true; } });
  const togglePerQ = () => { const v = !showPerQ; setShowPerQ(v); try { localStorage.setItem("pgame.dash.perq", v ? "1" : "0"); } catch { /* bỏ qua */ } };

  // Chỉ hiện 5 người dẫn đầu thay cho bảng cả lớp (chiếu màn hình thì không lộ MSSV, cảnh báo); cũng nhớ trong trình duyệt này
  const [top5, setTop5] = useState<boolean>(() => { try { return localStorage.getItem("pgame.dash.top5") === "1"; } catch { return false; } });
  const toggleTop5 = () => { const v = !top5; setTop5(v); try { localStorage.setItem("pgame.dash.top5", v ? "1" : "0"); } catch { /* bỏ qua */ } };

  const rows = useMemo(() => {
    const r = [...d.rows];
    if (sort === "progress") r.sort((a, b) => b.completed - a.completed || b.score - a.score);
    else if (sort === "name") r.sort((a, b) => (a.name || a.nick).localeCompare(b.name || b.nick));
    return r; // mặc định: đã xếp theo điểm
  }, [d.rows, sort]);

  const totals = useMemo(() => {
    const ans = d.rows.reduce((a, r) => a + r.answered, 0);
    const ok = d.rows.reduce((a, r) => a + r.correct, 0);
    const avg = d.rows.length ? Math.round(d.rows.reduce((a, r) => a + r.score, 0) / d.rows.length) : 0;
    const working = d.rows.filter((r) => r.stage === "answering" || r.stage === "review").length;
    return { pctCorrect: ans ? Math.round((100 * ok) / ans) : null, avg, working };
  }, [d.rows]);

  // Câu cả lớp hay sai: chỉ xét câu đã có ít nhất 3 người làm
  const hardest = useMemo(() => {
    let best = -1;
    let pct = 101;
    d.perQ.forEach((q, i) => {
      if (q.answered < 3) return;
      const p = (100 * q.correct) / q.answered;
      if (p < pct) { pct = p; best = i; }
    });
    return best >= 0 ? { i: best, pct: Math.round(pct) } : null;
  }, [d.perQ]);

  return (
    <>
      <div className="dash-stats" aria-live="polite">
        <div className="card"><div className="bignum">{d.finished}/{d.count}</div><div className="muted">đã hoàn thành</div></div>
        <div className="card"><div className="bignum">{totals.working}</div><div className="muted">đang làm</div></div>
        <div className="card"><div className="bignum">{totals.pctCorrect === null ? "–" : `${totals.pctCorrect}%`}</div><div className="muted">tỉ lệ đúng chung</div></div>
        <div className="card"><div className="bignum">{totals.avg}</div><div className="muted">điểm trung bình</div></div>
      </div>
      {d.count > 0 && d.finished === d.count ? <p className="ok-banner" role="status">✓ Tất cả đã làm xong. Bấm "Kết thúc buổi" để chốt kết quả và lưu báo cáo.</p> : null}
      {d.connected < d.count ? <p className="muted">{d.count - d.connected} người đang mất kết nối (bài làm của họ được giữ, họ vào lại là làm tiếp).</p> : null}

      <div className="card" style={{ overflowX: "auto" }}>
        <div className="row spread" style={{ marginBottom: 8 }}>
          <h3>{top5 ? "5 người dẫn đầu" : `Học sinh (${d.count})`}</h3>
          <div className="row" style={{ gap: 12 }}>
          {!top5 ? <label className="row muted" style={{ gap: 6 }}>
            Sắp xếp
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              <option value="score">theo điểm</option>
              <option value="progress">theo tiến độ</option>
              <option value="name">theo tên</option>
            </select>
          </label> : null}
          <button className="btn sm" aria-pressed={top5} onClick={toggleTop5}>{top5 ? "Hiện cả lớp" : "Chỉ hiện top 5"}</button>
          </div>
        </div>
        {top5 ? <Top5 d={d} across={showPerQ} /> : <div className="tablewrap"><table className="table dash-table">
          <thead>
            <tr><th>Họ tên · MSSV</th><th>Tiến độ</th><th>Đúng</th><th>Điểm</th><th>Thời gian</th><th>Trạng thái</th><th title="Tín hiệu tham khảo: rời màn hình làm bài, trả lời đúng quá nhanh">Cảnh báo</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.connected ? "" : "off"}>
                <td><Who p={r} />{r.connected ? "" : " ⚠"}</td>
                <td style={{ minWidth: 120 }}>
                  <div className="pbar" aria-label={`${r.completed}/${d.total} câu`}><i style={{ width: `${d.total ? (100 * r.completed) / d.total : 0}%` }} /></div>
                  <span className="muted">{r.completed}/{d.total}</span>
                </td>
                <td>{r.correct}/{r.answered}</td>
                <td>{r.score}</td>
                <td>{fmtDuration(r.timeMs)}</td>
                <td className="muted">{r.connected || r.stage === "done" ? stageText(r, d.total) : `${stageText(r, d.total)} (mất kết nối)`}</td>
                <td>
                  {r.away ? <span className="flag" title={`Rời màn hình làm bài ${r.away} lần, tổng ${r.awaySec} giây`}>⚠ rời {r.away}</span> : null}
                  {r.fast >= 3 ? <span className="flag" title={`${r.fast} câu đúng trong dưới 1 giây`}>⚡ {r.fast}</span> : null}
                  {r.offN ? <span className="flag soft" title={`Mất kết nối ${r.offN} lần, tổng ${r.offSec} giây (đã được bù thời gian). Thường do mạng yếu.`}>📶 {r.offN}</span> : null}
                  {r.shots ? <span className="flag" title={`${r.shots} lần bấm phím chụp màn hình / in trang`}>📷 {r.shots}</span> : null}
                </td>
                <td><button className="x" aria-label={`Loại ${personLabel(r)}`} title={`Loại ${personLabel(r)}`} disabled={!props.online} onClick={() => props.onKick(r)}>×</button></td>
              </tr>
            ))}
          </tbody>
        </table></div>}
      </div>

      <div className="card" style={{ display: "grid", gap: 8 }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <h3 id="perq-h" style={{ margin: 0 }}>Theo từng câu</h3>
          <button className="btn sm" aria-expanded={showPerQ} aria-controls="perq-body" onClick={() => togglePerQ()}>{showPerQ ? "Ẩn" : "Hiện"} thống kê từng câu</button>
        </div>
        {!showPerQ ? <p className="muted small" id="perq-body">Đang ẩn thống kê từng câu (ví dụ khi chiếu màn hình cho cả lớp). Bấm "Hiện" để xem lại; báo cáo sau buổi vẫn đầy đủ.</p> : <div id="perq-body" style={{ display: "grid", gap: 8 }}>
        {hardest ? <p>Câu cả lớp hay sai nhất hiện giờ: <strong>câu {hardest.i + 1}</strong> (chỉ {hardest.pct}% đúng).</p> : null}
        <ol className="qreport">
          {d.perQ.map((q, i) => {
            const pct = q.answered ? Math.round((100 * q.correct) / q.answered) : 0;
            return (
              <li key={i}>
                <span className="clip">{props.prompts[i] ? <Rich text={props.prompts[i]} /> : `Câu ${i + 1}`}</span>
                <div className="pbar" aria-label={`${pct}% đúng`}><i className={q.answered >= 3 && pct < 50 ? "bad" : ""} style={{ width: `${pct}%` }} /></div>
                <div className="muted">{q.answered ? `${pct}% đúng (${q.correct}/${q.answered} người đã làm)` : "chưa ai làm"}</div>
              </li>
            );
          })}
        </ol>
        </div>}
      </div>
    </>
  );
}

/** Biểu đồ điểm của 5 người dẫn đầu: thanh ngang khi còn phần thống kê từng câu ở dưới (đỡ tốn chiều cao), cột dọc khi phần đó đang ẩn. Dùng tên hiển thị như học sinh thấy, không có MSSV. */
function Top5({ d, across }: { d: Dash; across: boolean }) {
  const rows = d.rows.filter((r) => r.completed > 0).slice(0, 5); // máy chủ đã xếp theo điểm rồi đến thời gian; người chưa xong câu nào thì chưa tính là dẫn đầu
  if (!rows.length) return <p className="muted">Chưa có ai làm xong câu nào.</p>;
  const max = Math.max(1, ...rows.map((r) => r.score));
  return (
    <ol className={`top5 ${across ? "across" : "upright"}`}>
      {rows.map((r, i) => (
        <li key={r.id} title={`${r.nick}: ${r.score} điểm, xong ${r.completed}/${d.total} câu, ${fmtDuration(r.timeMs)}`} style={{ "--v": `${(100 * r.score) / max}%` } as CSSProperties}>
          <span className="t5-rk" aria-label={`Hạng ${i + 1}`}>{["🥇", "🥈", "🥉"][i] ?? i + 1}</span>
          <span className="t5-nm">{r.nick}</span>
          <span className="t5-tm muted small">{fmtDuration(r.timeMs)}</span>
          <span className="t5-plot"><i aria-hidden="true" /><strong>{r.score}</strong></span>
        </li>
      ))}
    </ol>
  );
}

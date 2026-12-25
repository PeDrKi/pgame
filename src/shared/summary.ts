// Tổng hợp điểm theo MSSV qua nhiều buổi chơi (ví dụ cả học kỳ). Hàm thuần để kiểm thử được.

export interface SummarySession { id: string; title: string; finishedAt: number; playedCount: number }
export interface SummaryPlayer { sessionId: string; sid: string; name: string; score: number; correct: number; timeMs?: number }
export interface SummaryRow {
  sid: string;
  /** Họ tên ở buổi gần nhất mà sinh viên có tham gia. */
  name: string;
  /** Điểm từng buổi (khóa là id buổi); buổi không tham gia thì không có khóa. */
  scores: Record<string, number>;
  /** Thời gian hoàn thành từng buổi (ms) và tổng cộng. */
  times: Record<string, number>;
  totalTimeMs: number;
  /** Số buổi đã tham gia / vắng (trong các buổi đang xét). */
  attended: number;
  missed: number;
  total: number;
  /** Điểm trung bình trên các buổi đã tham gia (làm tròn). */
  avg: number;
  /** Tỉ lệ câu đúng (%) trên các câu đã chơi ở những buổi đã tham gia; null nếu chưa có câu nào. */
  pctCorrect: number | null;
  /** Buổi cuối cùng có tham gia (ms). */
  last: number;
}

/**
 * `sessions` sắp mới nhất trước. Mỗi (buổi, MSSV) chỉ tính một dòng: nếu có nhiều dòng thì lấy điểm cao nhất.
 * Dòng không có MSSV (buổi cũ hoặc đã ẩn danh) bị bỏ qua vì không thể gộp.
 */
export function summarizeStudents(sessions: SummarySession[], players: SummaryPlayer[]): SummaryRow[] {
  const order = new Map(sessions.map((s, i) => [s.id, i]));
  const bySid = new Map<string, SummaryRow & { _ok: number; _played: number; _first: number }>();
  for (const p of players) {
    const si = order.get(p.sessionId);
    const sid = p.sid.trim().toUpperCase();
    if (si === undefined || !sid) continue;
    const ses = sessions[si];
    let r = bySid.get(sid);
    if (!r) { r = { sid, name: p.name, scores: {}, times: {}, totalTimeMs: 0, attended: 0, missed: 0, total: 0, avg: 0, pctCorrect: null, last: 0, _ok: 0, _played: 0, _first: si }; bySid.set(sid, r); }
    if (si < r._first) { r._first = si; r.name = p.name || r.name; } // mới nhất thắng
    if (!r.name && p.name) r.name = p.name;
    const had = r.scores[ses.id];
    if (had === undefined) {
      r.attended++; r.scores[ses.id] = p.score; r.times[ses.id] = p.timeMs ?? 0; r.totalTimeMs += p.timeMs ?? 0; r.total += p.score; r._ok += p.correct; r._played += ses.playedCount;
    } else if (p.score > had || (p.score === had && (p.timeMs ?? 0) < r.times[ses.id])) {
      r.total += p.score - had; r.scores[ses.id] = p.score;
      r.totalTimeMs += (p.timeMs ?? 0) - r.times[ses.id]; r.times[ses.id] = p.timeMs ?? 0;
    }
    r.last = Math.max(r.last, ses.finishedAt);
  }
  const rows: SummaryRow[] = [];
  for (const r of bySid.values()) {
    const { _ok, _played, _first, ...row } = r; void _first;
    row.missed = sessions.length - row.attended;
    row.avg = row.attended ? Math.round(row.total / row.attended) : 0;
    row.pctCorrect = _played ? Math.round((1000 * _ok) / _played) / 10 : null;
    rows.push(row);
  }
  return rows.sort((a, b) => b.total - a.total || a.totalTimeMs - b.totalTimeMs || a.name.localeCompare(b.name, "vi"));
}

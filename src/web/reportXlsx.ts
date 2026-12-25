import { buildXlsx, type Cell, type Sheet } from "../shared/xlsxWrite";
import type { Report } from "./Reports";

const fmt = (t: number) => new Date(t).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
const L = (id: string) => id.toUpperCase();
const suspect = (p: { awayCount?: number; fastCount?: number; shotCount?: number }) => (p.awayCount ?? 0) >= 3 || (p.fastCount ?? 0) >= 3 || (p.shotCount ?? 0) >= 1;

/** Các sheet của báo cáo một buổi chơi: số liệu để số (sắp xếp, lọc, tính toán được trong Excel). */
export function reportSheets(r: Report): Sheet[] {
  const s = r.session;
  const nP = r.players.length;
  const played = s.playedCount || r.questions.length;
  const avg = nP ? Math.round(r.players.reduce((a, p) => a + p.score, 0) / nP) : 0;
  const totalAns = r.questions.reduce((a, q) => a + q.answered + q.unanswered, 0);
  const totalOk = r.questions.reduce((a, q) => a + q.correctCount, 0);
  const hardest = [...r.questions].sort((a, b) => a.pctCorrect - b.pctCorrect)[0];

  const overview: Cell[][] = [
    ["Tên buổi", s.title],
    ["Mã PIN", s.pin],
    ["Bắt đầu", s.startedAt ? fmt(s.startedAt) : ""],
    ["Kết thúc", fmt(s.finishedAt)],
    ["Chế độ", s.mode === "self" ? "Tự làm bài (học sinh tự đi qua các câu)" : "Giảng viên điều khiển từng câu"],
    ["Số người chơi", nP],
    ["Số câu đã chơi", played],
    ["Tổng số câu của đề", s.questionCount],
    ["Điểm trung bình", avg],
    ["Thời gian hoàn thành trung bình (giây)", nP ? Math.round((10 * r.players.reduce((a, p) => a + p.timeSec, 0)) / nP) / 10 : 0],
    ["Điểm cao nhất", nP ? Math.max(...r.players.map((p) => p.score)) : 0],
    ["Tỉ lệ đúng chung (%)", totalAns ? Math.round((1000 * totalOk) / totalAns) / 10 : 0],
    ["Câu khó nhất", hardest ? `Câu ${hardest.position + 1} (${hardest.pctCorrect}% đúng): ${hardest.prompt}` : ""],
    ["Đảo thứ tự câu hỏi", s.shuffleQuestions ? "Có" : "Không"],
    ["Đảo thứ tự đáp án", s.shuffleOptions ? "Có" : "Không"],
    ["Ghi nhận rời màn hình", s.trackAway ? "Có" : "Không"],
  ];

  const ranking: Cell[][] = [[
    "Hạng", "Họ và tên", "MSSV", "Biệt danh", "Điểm", "Tổng thời gian (giây)", "Số câu đúng", "Tỉ lệ đúng (%)", "Chuỗi đúng dài nhất", "Chưa trả lời",
    "Số lần rời màn hình", "Giây rời màn hình", "Số câu đúng dưới 1 giây", "Số lần bấm phím chụp màn hình", "Số lần mất kết nối", "Giây mất kết nối", "Nên xem lại",
  ]];
  for (const p of r.players) {
    ranking.push([
      p.rank, p.name, p.studentId, p.nickname, p.score, p.timeSec, p.correctCount, played ? Math.round((1000 * p.correctCount) / played) / 10 : 0, p.bestStreak, p.unanswered,
      p.awayCount ?? 0, p.awaySec ?? 0, p.fastCount ?? 0, p.shotCount ?? 0, p.offCount ?? 0, p.offSec ?? 0, suspect(p) ? "Có" : "Không",
    ]);
  }

  const maxOpt = r.questions.reduce((m, q) => Math.max(m, q.options.length), 0);
  const perQ: Cell[][] = [[
    "Câu", "Đề bài", "Đáp án đúng", "Số người đúng", "Số người sai", "Không trả lời", "Tỉ lệ đúng (%)", "Thời gian trả lời trung bình (giây)",
    ...Array.from({ length: maxOpt }, (_, i) => `Số người chọn ${String.fromCharCode(65 + i)}`),
  ]];
  for (const q of r.questions) {
    const right = q.options.filter((o) => q.correct.includes(o.id)).map((o) => `${L(o.id)}. ${o.text}`).join("\n");
    perQ.push([
      q.position + 1, q.prompt, right, q.correctCount, Math.max(0, q.answered - q.correctCount), q.unanswered, q.pctCorrect, q.avgSec,
      ...Array.from({ length: maxOpt }, (_, i) => (q.options[i] ? q.optionCounts[q.options[i].id] ?? 0 : null)),
    ]);
  }

  const qHead = r.questions.map((q) => `Câu ${q.position + 1}`);
  const picked: Cell[][] = [["Hạng", "Họ và tên", "MSSV", ...qHead]];
  const points: Cell[][] = [["Hạng", "Họ và tên", "MSSV", ...qHead, "Tổng"]];
  for (const p of r.players) {
    picked.push([p.rank, p.name, p.studentId, ...r.questions.map((q) => { const a = p.answers[q.position]; return a ? `${a.r.map(L).join("+")} ${a.c ? "✓" : "✗"}` : "–"; })]);
    points.push([p.rank, p.name, p.studentId, ...r.questions.map((q) => p.answers[q.position]?.p ?? 0), p.score]);
  }

  const absent: Sheet[] = r.roster
    ? [{ name: "Vắng mặt", rows: [["MSSV", "Họ và tên"] as Cell[], ...r.roster.absent.map((a) => [a.sid, a.name] as Cell[])], widths: [16, 36] }]
    : [];
  return [
    { name: "Tổng quan", rows: overview, header: false, widths: [28, 70] },
    { name: "Xếp hạng", rows: ranking, widths: [7, 26, 14, 16, 9, 14, 11, 12, 14, 12, 14, 14, 16, 18, 14, 14, 12] },
    { name: "Theo câu hỏi", rows: perQ, widths: [6, 60, 36, 12, 12, 12, 12, 16] },
    { name: "Đáp án đã chọn", rows: picked },
    { name: "Điểm từng câu", rows: points },
    ...absent,
  ];
}

export const reportToXlsx = (r: Report) => buildXlsx(reportSheets(r));

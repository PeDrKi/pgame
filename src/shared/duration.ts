/** Thời gian hoàn thành để hiển thị: "42,5 giây", "3 phút 5 giây". */
export function fmtDuration(ms: number): string {
  const t = Math.round(Math.max(0, ms) / 100); // phần mười giây
  if (t < 600) return `${String(t / 10).replace(".", ",")} giây`;
  const s = Math.round(t / 10);
  return `${Math.floor(s / 60)} phút ${s % 60} giây`;
}

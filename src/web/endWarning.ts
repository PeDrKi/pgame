import type { Dash } from "./Dashboard";
import { personLabel, type PersonInfo } from "./ui";

const SHOW = 5; // hộp xác nhận chỉ liệt kê vài tên đầu để không tràn màn hình khi lớp đông
const list = (names: string[]) => names.slice(0, SHOW).map((n) => `• ${n}`).join("\n") + (names.length > SHOW ? `\n… và ${names.length - SHOW} người khác` : "");

/** Lời hỏi xác nhận khi kết thúc buổi tự làm: cảnh báo ai còn câu chưa làm. */
export function endSelfText(d: Dash | null): string {
  if (!d) return "Kết thúc buổi làm bài? Học sinh chưa làm xong sẽ bị chốt ở câu đang làm.";
  const left = d.rows.filter((r) => r.completed < d.total);
  if (!left.length) return "Tất cả học sinh đã làm xong. Kết thúc buổi làm bài?";
  return `⚠ Còn ${left.length}/${d.count} học sinh chưa làm xong:\n${list(left.map((r) => `${personLabel(r)}: xong ${r.completed}/${d.total} câu${r.connected ? "" : ", mất kết nối"}`))}\n\nKết thúc bây giờ thì các câu chưa làm không có điểm và không làm tiếp được. Vẫn kết thúc?`;
}

/** Như trên cho chế độ giảng viên điều khiển: `waiting` là những người đang kết nối mà chưa trả lời câu hiện tại. */
export function endLiveText(waiting: PersonInfo[]): string {
  if (!waiting.length) return "Kết thúc lượt chơi?";
  return `⚠ Còn ${waiting.length} học sinh đang làm câu hiện tại:\n${list(waiting.map(personLabel))}\n\nKết thúc bây giờ thì các bạn này không có điểm câu này. Vẫn kết thúc?`;
}

import { useCallback, useEffect, useRef, useState } from "react";
import { useCountdown, type PublicQuestion } from "./ui";
import { plain, questionIntro } from "./speech";

export { plain, questionIntro };


export interface Notice { key: string; text: string }

/**
 * Vùng thông báo cho trình đọc màn hình (không hiện trên màn hình). Đồng hồ đếm ngược hiển thị cố ý không đọc từng giây;
 * thay vào đó vùng này đọc: khi sang câu mới (kèm đề và phương án), "Còn 10 giây", "Còn 5 giây", "Hết giờ", và các thông báo `notice` do nơi dùng truyền vào (kết quả, kết thúc…).
 *  - `active`: đang có câu hỏi mở.  - `quiet`: người dùng đã trả lời xong thì không nhắc giờ nữa.
 *  - `timeUp`: đọc "Hết giờ" (đặt false nếu nơi dùng đã có thông báo hết giờ riêng).
 * Tách thành thành phần riêng để đồng hồ 5 lần/giây chỉ vẽ lại vùng nhỏ này.
 */
export function SrAnnouncer({ q, active, quiet = false, notice = null, timeUp = true }: { q: PublicQuestion | null; active: boolean; quiet?: boolean; notice?: Notice | null; timeUp?: boolean }) {
  const [msg, setMsg] = useState({ t: "", n: 0 });
  const say = useCallback((t: string) => setMsg((m) => ({ t, n: m.n + 1 })), []);
  const { secs } = useCountdown(active ? q : null);
  const lastPos = useRef<number | null>(null);
  const said = useRef(new Set<number>());
  const lastKey = useRef<string | null>(null);

  useEffect(() => {
    if (!active || !q) { lastPos.current = null; return; }
    if (lastPos.current !== q.pos) { lastPos.current = q.pos; said.current = new Set(); say(questionIntro(q)); }
  }, [active, q?.pos]);

  useEffect(() => {
    if (!active || !q || quiet || secs === null) return;
    const lim = q.timeLimitSec ?? 0;
    const mark = (k: number, text: string) => { if (!said.current.has(k)) { said.current.add(k); say(text); } };
    if (secs === 10 && lim > 10) mark(10, "Còn 10 giây");
    else if (secs === 5 && lim > 5) mark(5, "Còn 5 giây");
    else if (secs === 0 && timeUp) mark(0, "Hết giờ");
  }, [secs, active, quiet]);

  useEffect(() => {
    if (!notice || notice.key === lastKey.current) return;
    lastKey.current = notice.key;
    say(notice.text);
  }, [notice?.key]);

  return <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="sr-live">{msg.t}{msg.n % 2 ? " " : ""}</div>;
}

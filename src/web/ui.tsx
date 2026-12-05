import { useEffect, useState } from "react";
import { Rich } from "./Math";

export interface PublicQuestion {
  pos: number;
  total: number;
  qtype: "single" | "multi";
  prompt: string;
  options: { id: string; text: string }[];
  timeLimitSec: number | null; // null = không giới hạn
  endsAt: number | null;
  serverNow: number;
  receivedAt: number; // mốc máy này nhận tin, để bù lệch đồng hồ khi hiển thị
  receivedPerf: number; // mốc đo bằng performance.now(), để tính thời gian từ lúc nhận câu hỏi đến lúc bấm đáp án
}

export interface RevealInfo {
  pos: number;
  correct: string[];
  explanation: string | null;
  stats: Record<string, number>;
  top5?: { nick: string; score: number }[]; // chỉ có ở tin gửi cho host
  count: number;
  hidden?: boolean; // chế độ tự làm: giảng viên chưa cho xem đáp án
}

export const ANSWER_STYLES: Record<string, { color: string; shape: string }> = {
  a: { color: "var(--ans-a)", shape: "A" },
  b: { color: "var(--ans-b)", shape: "B" },
  c: { color: "var(--ans-c)", shape: "C" },
  d: { color: "var(--ans-d)", shape: "D" },
};
const FALLBACK = ["a", "b", "c", "d"];
/** Chữ cái và màu theo VỊ TRÍ hiển thị (đáp án có thể bị đảo thứ tự riêng cho từng học sinh nên không dùng id của đáp án). */
export const styleAt = (i: number) => ANSWER_STYLES[FALLBACK[i % 4]];

/** Giây còn lại. Chỉ để hiển thị: điểm do server tính bằng đồng hồ của server. */
export function useCountdown(q: PublicQuestion | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!q) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [q]);
  if (!q || q.endsAt === null || q.timeLimitSec === null) return { secs: null as number | null, frac: 1 };
  const skew = q.serverNow - q.receivedAt; // đồng hồ server trừ đồng hồ máy tại thời điểm nhận
  const leftMs = q.endsAt - (now + skew);
  return {
    secs: Math.max(0, Math.ceil(leftMs / 1000)) as number | null,
    frac: Math.max(0, Math.min(1, leftMs / (q.timeLimitSec * 1000))),
  };
}

export function Timer({ q }: { q: PublicQuestion }) {
  const { secs, frac } = useCountdown(q);
  if (secs === null) {
    return <div className="timer" title="Không giới hạn thời gian" aria-label="Không giới hạn thời gian">∞</div>;
  }
  return (
    <div>
      <div className="timer" aria-live="off">{secs}</div>
      <div className="timebar" aria-hidden><div style={{ width: `${frac * 100}%` }} /></div>
    </div>
  );
}

export function Leaderboard({ rows }: { rows: { nick: string; score: number }[] }) {
  return (
    <div className="lb">
      {rows.map((r, i) => (
        <div className="line" key={r.nick}>
          <span>{i + 1}. {r.nick}</span>
          <span>{r.score}</span>
        </div>
      ))}
    </div>
  );
}

export function Podium({ rows }: { rows: { nick: string; score: number }[] }) {
  const cls = ["p1", "p2", "p3"];
  const order = [1, 0, 2].filter((i) => rows[i]); // 2 - 1 - 3
  return (
    <div className="podium">
      {order.map((i) => (
        <div key={i} className={`step ${cls[i]}`}>
          <div className="bignum" style={{ fontSize: 40 }}>{["🥇", "🥈", "🥉"][i]}</div>
          <div style={{ fontWeight: 700 }}>{rows[i].nick}</div>
          <div className="muted">{rows[i].score}</div>
        </div>
      ))}
    </div>
  );
}

/** Gắn mốc nhận tin để tính độ lệch đồng hồ khi hiển thị đếm ngược. */
export function stampQuestion(m: any): PublicQuestion {
  return { ...(m as Omit<PublicQuestion, "receivedAt" | "receivedPerf">), receivedAt: Date.now(), receivedPerf: performance.now() };
}

/** Lưới đáp án: dùng cho học sinh (bấm được) và cho màn hình host (chỉ xem, có thống kê khi reveal). */
export function Options(props: {
  options: { id: string; text: string }[];
  selected?: string[];
  onPick?: (id: string) => void;
  disabled?: boolean;
  reveal?: { correct: string[]; stats: Record<string, number> };
}) {
  const { options, selected = [], onPick, disabled, reveal } = props;
  return (
    <div className={`options ${options.length > 2 ? "two" : ""}`}>
      {options.map((o, i) => {
        const st = styleAt(i);
        const isCorrect = reveal?.correct.includes(o.id);
        const cls = ["opt", selected.includes(o.id) ? "sel" : "", reveal && !isCorrect ? "dim" : ""].join(" ");
        return (
          <button
            key={o.id}
            className={cls}
            style={{ background: st.color }}
            disabled={disabled || !onPick}
            onClick={() => onPick?.(o.id)}
            aria-pressed={selected.includes(o.id)}
          >
            {st.shape ? <span className="shape" aria-hidden>{st.shape}</span> : null}
            <span><Rich text={o.text} /></span>
            {reveal ? (
              <>
                <span className="count">{reveal.stats[o.id] ?? 0}</span>
                <span className="mark" aria-label={isCorrect ? "đúng" : "sai"}>{isCorrect ? "✓" : "✗"}</span>
              </>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

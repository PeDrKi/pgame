import { fmtDuration } from "../shared/duration";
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
  top5?: { nick: string; score: number; timeMs: number }[]; // chỉ có ở tin gửi cho host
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
  // đổi màu khi sắp hết giờ: vàng khi còn dưới 30%, đỏ và nhấp nháy ở 5 giây cuối
  const tone = secs <= 5 ? "urgent" : frac <= 0.3 ? "warn" : "";
  return (
    <div>
      <div className={`timer ${tone}`} aria-live="off">{secs}</div>
      <div className="timebar" aria-hidden><div className={tone} style={{ width: `${frac * 100}%` }} /></div>
    </div>
  );
}

/** Rung nhẹ trên điện thoại hỗ trợ (Android); bỏ qua khi người dùng chọn giảm chuyển động. */
export function buzz(pattern: number | number[]) {
  try {
    if (typeof navigator === "undefined" || !navigator.vibrate) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    navigator.vibrate(pattern);
  } catch { /* không hỗ trợ thì thôi */ }
}

/** Số chạy từ 0 lên giá trị đích (0,7 giây); giảm chuyển động thì hiện luôn. */
export function CountUp({ to, prefix = "", ms = 700 }: { to: number; prefix?: string; ms?: number }) {
  const still = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [v, setV] = useState(still || to <= 0 ? to : 0);
  useEffect(() => {
    if (still || to <= 0) { setV(to); return; }
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setV(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <span aria-label={`${prefix}${to}`}>{prefix}{v}</span>;
}

/** Họ tên thật + MSSV (+ biệt danh nếu có) của một người chơi: chỉ dùng ở màn hình giảng viên. */
export interface PersonInfo { nick: string; name?: string; sid?: string; alias?: string }
export const personLabel = (p: PersonInfo): string => `${p.name || p.nick}${p.sid ? ` (${p.sid})` : ""}`;
export function Who({ p }: { p: PersonInfo }) {
  return (
    <>
      <span className="who-name">{p.name || p.nick}</span>
      {p.sid ? <span className="who-sid"> {p.sid}</span> : null}
      {p.alias ? <span className="who-alias" title="Biệt danh"> “{p.alias}”</span> : null}
    </>
  );
}

export function Leaderboard({ rows }: { rows: { nick: string; score: number; timeMs: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.score));
  return (
    <div className="lb">
      {rows.map((r, i) => (
        <div className="line" key={r.nick} style={{ "--w": `${Math.round((Math.max(0, r.score) / max) * 100)}%`, animationDelay: `${i * 70}ms` } as any}>
          <span className="rk" aria-label={`Hạng ${i + 1}`}>{["🥇", "🥈", "🥉"][i] ?? i + 1}</span>
          <span className="nm">{r.nick} <small className="muted">⏱ {fmtDuration(r.timeMs)}</small></span>
          <span className="sc">{r.score}</span>
        </div>
      ))}
    </div>
  );
}

export function Podium({ rows }: { rows: { nick: string; score: number; timeMs: number }[] }) {
  const cls = ["p1", "p2", "p3"];
  const order = [1, 0, 2].filter((i) => rows[i]); // 2 - 1 - 3
  return (
    <div className="podium">
      {order.map((i) => (
        <div key={i} className={`step ${cls[i]}`}>
          <div className="bignum" style={{ fontSize: 40 }}>{["🥇", "🥈", "🥉"][i]}</div>
          <div style={{ fontWeight: 700 }}>{rows[i].nick}</div>
          <div className="muted">{rows[i].score}</div>
          <div className="muted small">⏱ {fmtDuration(rows[i].timeMs)}</div>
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
        const answeredOther = !reveal && !!disabled && selected.length > 0 && !selected.includes(o.id); // đã trả lời: mờ các đáp án khác
        const cls = ["opt", selected.includes(o.id) ? "sel" : "", (reveal && !isCorrect) || answeredOther ? "dim" : ""].join(" ");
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

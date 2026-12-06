import { useEffect, useState } from "react";
import { api } from "./api";
import { DAILY_ROWS_LIMIT, estimateRows, levelOf, pctOf, sessionsLeft, type Mode, type UsageLevel } from "../shared/usage";

/** Dữ liệu từ /api/usage: ước tính mức dùng hạn mức miễn phí hôm nay (theo ngày UTC). */
export interface Usage { available: boolean; limit?: number; used?: number; pct?: number; level?: UsageLevel; sessions?: number; resetAt?: number }

export function useUsage(hostKey: string, refreshKey: unknown = 0): Usage | null {
  const [u, setU] = useState<Usage | null>(null);
  useEffect(() => {
    if (!hostKey) return;
    let dead = false;
    api<Usage>("/api/usage", hostKey).then((r) => { if (!dead) setU(r); }, () => { /* không lấy được thì không hiện gì, không chặn việc tạo phòng */ });
    return () => { dead = true; };
  }, [hostKey, refreshKey]);
  return u;
}

const resetText = (ms?: number) => {
  if (!ms) return "";
  const d = new Date(ms);
  const hm = d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  return `${hm} ${d.toDateString() === new Date().toDateString() ? "hôm nay" : "ngày mai"}`;
};
const fmt = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n))).replace(".", ",");

const EXPECT_KEY = "pgame.expectedPlayers";
const readExpect = () => { try { const n = Number(localStorage.getItem(EXPECT_KEY)); return n >= 1 && n <= 500 ? n : 70; } catch { return 70; } };

/** Thẻ dự báo ở màn hình Tạo phòng: hôm nay đã dùng bao nhiêu và buổi này sẽ tốn bao nhiêu. */
export function UsageCard({ hostKey, mode, questions }: { hostKey: string; mode: Mode; questions: number }) {
  const usage = useUsage(hostKey);
  const [players, setPlayers] = useState(readExpect);
  if (!usage || !usage.available) return null;
  const used = usage.used ?? 0;
  const forecast = questions > 0 ? estimateRows(mode, players, questions) : 0;
  const nowPct = pctOf(used);
  const addPct = pctOf(forecast);
  const afterPct = pctOf(used + forecast);
  const level = levelOf(afterPct);
  const left = forecast > 0 ? sessionsLeft(used, forecast) : null;
  return (
    <section className={`panel usage ${level}`} aria-label="Hạn mức miễn phí hôm nay">
      <div className="panel-head"><h2>Hạn mức miễn phí hôm nay <span className="muted small">(ước tính)</span></h2></div>
      <div className="usagebar" role="img" aria-label={`Đã dùng khoảng ${fmt(nowPct)}%, sau buổi này khoảng ${fmt(afterPct)}%`}>
        <i className="u-now" style={{ width: `${Math.min(100, nowPct)}%` }} />
        <i className="u-add" style={{ width: `${Math.max(0, Math.min(100 - Math.min(100, nowPct), addPct))}%` }} />
      </div>
      <div className="row usagenums">
        <span>Đã dùng <strong>~{fmt(nowPct)}%</strong>{usage.sessions ? ` (${usage.sessions} buổi)` : ""}</span>
        {forecast > 0 ? <span>Buổi này <strong>+{fmt(addPct)}%</strong> → <strong>~{fmt(afterPct)}%</strong></span> : <span className="muted">Chọn đề để xem dự báo buổi này.</span>}
        <label className="expect">Số người dự kiến
          <input type="number" min={1} max={500} inputMode="numeric" value={players} onChange={(e) => { const n = Math.max(1, Math.min(500, Math.round(Number(e.target.value) || 1))); setPlayers(n); try { localStorage.setItem(EXPECT_KEY, String(n)); } catch { /* bỏ qua */ } }} />
        </label>
      </div>
      {level === "danger" ? (
        <p className="usage-msg danger" role="alert">Có thể vượt hạn mức miễn phí của ngày: khi hết hạn mức, phòng sẽ bị lỗi giữa buổi và học sinh không gửi được đáp án. Nên chia lớp thành các nhóm, hoặc chờ hạn mức đặt lại lúc {resetText(usage.resetAt)}, hoặc nâng cấp gói Cloudflare.</p>
      ) : level === "warn" ? (
        <p className="usage-msg warn">Sau buổi này sẽ dùng khoảng {fmt(afterPct)}% hạn mức ngày. Nên để dành cho buổi quan trọng; hạn mức đặt lại lúc {resetText(usage.resetAt)}.</p>
      ) : left !== null ? (
        <p className="muted small">Còn khoảng {left > 99 ? "hơn 99" : left} buổi như thế này trong ngày. Hạn mức đặt lại lúc {resetText(usage.resetAt)}.</p>
      ) : null}
      <p className="muted small">Ước tính từ lịch sử buổi chơi của cả hai giảng viên (chung một tài khoản Cloudflare), tính theo giới hạn {DAILY_ROWS_LIMIT.toLocaleString("vi-VN")} lượt ghi/ngày của Durable Object; có thể lệch so với số liệu thật ở trang Cloudflare.</p>
    </section>
  );
}

/** Dải cảnh báo ở phòng chờ khi hôm nay đã dùng nhiều. */
export function UsageBanner({ hostKey }: { hostKey: string }) {
  const usage = useUsage(hostKey);
  if (!usage?.available || usage.level === undefined || usage.level === "ok") return null;
  const danger = usage.level === "danger";
  return (
    <div className={`usage-banner ${danger ? "danger" : "warn"}`} role={danger ? "alert" : "status"}>
      {danger
        ? `Hôm nay đã dùng khoảng ${fmt(usage.pct ?? 0)}% hạn mức miễn phí (ước tính): phòng có thể bị lỗi nếu hết hạn mức. Hạn mức đặt lại lúc ${resetText(usage.resetAt)}.`
        : `Hôm nay đã dùng khoảng ${fmt(usage.pct ?? 0)}% hạn mức miễn phí (ước tính). Hạn mức đặt lại lúc ${resetText(usage.resetAt)}.`}
    </div>
  );
}

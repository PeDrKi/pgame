import { useEffect, useRef, useState } from "react";

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Nền lặp lại: tên học sinh + mã phòng in mờ chéo toàn màn hình. Ảnh chụp (kể cả cắt một phần) vẫn mang tên người chụp. */
export function watermark(text: string): string {
  const t = esc(text);
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='150'><g transform='rotate(-24 120 75)' font-family='Arial,sans-serif' font-size='15' font-weight='700' text-anchor='middle'>` +
    `<text x='121' y='77' fill='white' fill-opacity='.4'>${t}</text><text x='120' y='76' fill='black' fill-opacity='.17'>${t}</text></g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Phím chụp màn hình / in trang thường gặp (không bắt được chụp bằng máy khác hay nút nguồn trên điện thoại). */
export function isShotKey(e: KeyboardEvent): boolean {
  if (e.key === "PrintScreen" || e.code === "PrintScreen" || e.key === "Snapshot") return true;
  if (e.metaKey && e.shiftKey && ["Digit3", "Digit4", "Digit5", "KeyS"].includes(e.code)) return true; // Cmd+Shift+3/4/5 (Mac), Win+Shift+S (Windows)
  if ((e.ctrlKey || e.metaKey) && e.code === "KeyP") return true; // in trang
  return false;
}

/**
 * Hạn chế chụp màn hình khi đang xem câu hỏi: in tên mờ lên màn hình, che nội dung khi cửa sổ mất focus
 * hoặc vừa bấm phím chụp, và báo cho máy chủ để giảng viên biết. Trình duyệt không thể chặn hẳn việc chụp ảnh.
 */
export function ShotShield({ nick, pin, active, onShot }: { nick: string; pin: string; active: boolean; onShot: () => void }) {
  const [blurred, setBlurred] = useState(false);
  const [flash, setFlash] = useState(false);
  const lastShot = useRef(0);
  const onShotRef = useRef(onShot);
  onShotRef.current = onShot;

  useEffect(() => {
    if (!active) { setBlurred(false); return; }
    const check = () => setBlurred(document.visibilityState === "hidden" || !document.hasFocus());
    const trip = (e?: Event) => {
      setFlash(true);
      setTimeout(() => setFlash(false), 2500);
      try { void navigator.clipboard?.writeText("PGame: không được chụp màn hình khi đang làm bài."); } catch { /* không có quyền ghi clipboard */ }
      const now = Date.now();
      if (now - lastShot.current > 2000) { lastShot.current = now; onShotRef.current(); }
      if (e && e.type !== "beforeprint") e.preventDefault();
    };
    const onKey = (e: KeyboardEvent) => { if (isShotKey(e)) trip(e); };
    const onPrint = () => trip();
    check();
    window.addEventListener("blur", check);
    window.addEventListener("focus", check);
    window.addEventListener("pagehide", check);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("beforeprint", onPrint);
    document.body.classList.add("no-print");
    return () => {
      window.removeEventListener("blur", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("pagehide", check);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("beforeprint", onPrint);
      document.body.classList.remove("no-print");
    };
  }, [active]);

  if (!active) return null;
  const cover = blurred || flash;
  return (
    <>
      <div className="shot-mark" aria-hidden="true" style={{ backgroundImage: watermark(`${nick} · ${pin}`) }} />
      {cover ? (
        <div className="shot-cover" role="alert" data-testid="shot-cover">
          <strong>Nội dung đang được ẩn</strong>
          <span>{flash ? "Phát hiện phím chụp màn hình. Việc này đã được ghi lại." : "Hãy quay lại màn hình làm bài để xem tiếp câu hỏi."}</span>
        </div>
      ) : null}
    </>
  );
}

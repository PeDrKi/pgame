import { useEffect, useRef } from "react";

const COLORS = ["#e11d48", "#2563eb", "#d97706", "#16a34a", "#7c3aed", "#facc15", "#06b6d4"];
interface P { x: number; y: number; vx: number; vy: number; rot: number; vr: number; w: number; h: number; color: string; round: boolean; delay: number }

/** Người dùng đã bật "giảm chuyển động" trong hệ điều hành thì không phát hiệu ứng. */
export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Pháo giấy: mỗi lần `fire` tăng lên là bắn một đợt (0 = chưa bắn). Chỉ dùng canvas, không thư viện;
 * tự dừng sau ~3,5 giây, không nhận chuột/cảm ứng và không ảnh hưởng đọc màn hình (aria-hidden).
 * "big": hai khẩu bắn từ hai góc dưới và mưa giấy từ trên; "small": một đợt nhỏ từ giữa dưới (dùng cho chuỗi đúng).
 */
export function Confetti({ fire, power = "big" }: { fire: number; power?: "big" | "small" }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!fire || !cv || reducedMotion()) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = window.innerWidth, H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const lowEnd = (navigator.hardwareConcurrency || 4) <= 4;
    const scale = Math.min(1.4, Math.max(0.6, W / 800)); // điện thoại nhỏ thì hạt nhỏ hơn
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const make = (x: number, y: number, ang: number, spread: number, speed: number, delay = 0): P => {
      const a = ang + rnd(-spread, spread), v = speed * rnd(0.55, 1);
      return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: rnd(0, 6.28), vr: rnd(-9, 9), w: rnd(6, 11) * scale, h: rnd(10, 18) * scale, color: COLORS[(Math.random() * COLORS.length) | 0], round: Math.random() < 0.25, delay };
    };
    const ps: P[] = [];
    const n = (power === "big" ? 130 : 45) * (lowEnd ? 0.55 : 1);
    const sp = Math.max(500, Math.min(1100, H * 1.05));
    if (power === "big") {
      for (let i = 0; i < n * 0.4; i++) ps.push(make(0, H, -Math.PI / 3, 0.35, sp));
      for (let i = 0; i < n * 0.4; i++) ps.push(make(W, H, (-2 * Math.PI) / 3, 0.35, sp));
      for (let i = 0; i < n * 0.2; i++) ps.push(make(rnd(0, W), -20, Math.PI / 2, 0.5, rnd(80, 220), rnd(0.3, 1.4)));
    } else {
      for (let i = 0; i < n; i++) ps.push(make(W / 2, H, -Math.PI / 2, 0.5, sp * 0.8));
    }
    const TOTAL = 3.5, FADE = 0.8, G = 900, DRAG = 0.992;
    let last = performance.now(), t = 0, raf = 0;
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
      ctx.clearRect(0, 0, W, H);
      const alpha = t > TOTAL - FADE ? Math.max(0, (TOTAL - t) / FADE) : 1;
      for (const p of ps) {
        if (t < p.delay) continue;
        p.vy += G * dt; p.vx *= DRAG; p.vy *= DRAG; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        if (p.y > H + 40) continue;
        ctx.save(); ctx.globalAlpha = alpha; ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color;
        if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, 6.2832); ctx.fill(); } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (t < TOTAL) raf = requestAnimationFrame(step); else ctx.clearRect(0, 0, W, H);
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); ctx.clearRect(0, 0, W, H); };
  }, [fire, power]);
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}

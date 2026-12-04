import { useEffect, useState } from "react";

/** Mã QR dạng SVG (vẽ ngay trên máy, không gọi dịch vụ ngoài). Thư viện chỉ tải khi giảng viên mở phòng. */
export function JoinQr({ url, size = 200 }: { url: string; size?: number }) {
  const [shape, setShape] = useState<{ n: number; d: string } | null>(null);
  useEffect(() => {
    let live = true;
    import("qrcode-generator").then((m) => {
      const qr = m.default(0, "M");
      qr.addData(url);
      qr.make();
      const n = qr.getModuleCount();
      let d = "";
      for (let r = 0; r < n; r++) {
        let c = 0;
        while (c < n) {
          if (!qr.isDark(r, c)) { c++; continue; }
          let e = c;
          while (e < n && qr.isDark(r, e)) e++;
          d += `M${c} ${r}h${e - c}v1h-${e - c}z`;
          c = e;
        }
      }
      if (live) setShape({ n, d });
    }).catch(() => { if (live) setShape(null); });
    return () => { live = false; };
  }, [url]);
  if (!shape) return <div className="qrbox" style={{ width: size, height: size }} aria-busy="true" />;
  const pad = 3; // vùng trống quanh mã giúp điện thoại quét dễ hơn, kể cả khi giao diện tối
  return (
    <svg className="qrbox" width={size} height={size} viewBox={`${-pad} ${-pad} ${shape.n + pad * 2} ${shape.n + pad * 2}`} shapeRendering="crispEdges" role="img" aria-label="Mã QR để vào phòng">
      <rect x={-pad} y={-pad} width={shape.n + pad * 2} height={shape.n + pad * 2} fill="#fff" />
      <path d={shape.d} fill="#000" />
    </svg>
  );
}

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* thử cách cũ bên dưới */ }
  try {
    const t = document.createElement("textarea");
    t.value = text;
    t.setAttribute("readonly", "");
    t.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  } catch { return false; }
}

/** Nút sao chép liên kết vào phòng. Không copy được (trình duyệt chặn) thì hiện liên kết để tự chọn. */
export function CopyLink({ url, label = "Sao chép liên kết" }: { url: string; label?: string }) {
  const [st, setSt] = useState<"idle" | "ok" | "fail">("idle");
  useEffect(() => {
    if (st === "idle") return;
    const t = setTimeout(() => setSt("idle"), st === "ok" ? 2000 : 6000);
    return () => clearTimeout(t);
  }, [st]);
  return (
    <>
      <button className="btn" onClick={async () => setSt((await copyText(url)) ? "ok" : "fail")}>
        {st === "ok" ? "Đã sao chép ✓" : label}
      </button>
      {st === "fail" ? <input className="copyfail" readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Liên kết vào phòng" /> : null}
    </>
  );
}

/** Mã QR cỡ lớn để chiếu lên màn hình cho cả lớp quét. Bấm ra ngoài hoặc phím Esc để đóng. */
export function QrOverlay({ url, pin, onClose }: { url: string; pin: string; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const size = Math.max(200, Math.min(640, Math.floor(Math.min(window.innerWidth * 0.86, window.innerHeight * 0.6))));
  return (
    <div className="qroverlay" role="dialog" aria-modal="true" aria-label="Mã QR vào phòng" onClick={onClose}>
      <div className="qrpanel" onClick={(e) => e.stopPropagation()}>
        <JoinQr url={url} size={size} />
        <div className="qrpin">PIN <strong>{pin}</strong></div>
        <div className="muted small qrurl">{url}</div>
        <div className="row" style={{ justifyContent: "center" }}>
          <CopyLink url={url} />
          <button className="btn primary" onClick={onClose}>Đóng</button>
        </div>
      </div>
    </div>
  );
}

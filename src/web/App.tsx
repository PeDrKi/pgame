import { lazy, Suspense, useState } from "react";
import { Player } from "./Player";

// Mã của giảng viên (đọc Excel/CSV, bảng điều khiển) chỉ tải khi mở /host, để điện thoại học sinh tải ít hơn trên mạng yếu.
const Host = lazy(() => import("./Host").then((m) => ({ default: m.Host })));

function Home() {
  const [pin, setPin] = useState("");
  return (
    <main className="screen center">
      <h1>PGame</h1>
      <form
        style={{ display: "grid", gap: 12, justifyItems: "center", width: "100%" }}
        onSubmit={(e) => { e.preventDefault(); if (pin.length === 6) location.assign(`/p/${pin}`); }}
      >
        <input
          className="pin"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          placeholder="PIN"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          aria-label="Mã PIN"
        />
        <button className="btn primary" disabled={pin.length !== 6}>Vào phòng</button>
      </form>
      <a className="link" href="/host">Tôi là giảng viên</a>
    </main>
  );
}

export function App() {
  const path = location.pathname;
  const m = path.match(/^\/p\/(\d{6})$/);
  if (path === "/host") {
    return (
      <Suspense fallback={<main className="screen center"><p className="muted">Đang tải…</p></main>}>
        <Host />
      </Suspense>
    );
  }
  if (m) return <Player pin={m[1]} />;
  return <Home />;
}

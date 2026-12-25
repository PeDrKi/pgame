import { useState } from "react";
import { Icon } from "./icons";

/** Nền sáng/tối: người dùng chọn, hoặc theo cài đặt của máy. CSS chỉ nhìn `data-theme` trên thẻ html (index.html đặt sẵn trước khi vẽ để không chớp màu). */
type Theme = "auto" | "light" | "dark";
const KEY = "pgame.theme";
const LABEL: Record<Theme, string> = { auto: "theo máy", light: "sáng", dark: "tối" };
const system = matchMedia("(prefers-color-scheme: dark)");
const sys = () => (system.matches ? "dark" : "light");

let current: Theme = (() => { try { const t = localStorage.getItem(KEY); return t === "light" || t === "dark" ? t : "auto"; } catch { return "auto"; } })();
const apply = () => { document.documentElement.dataset.theme = current === "auto" ? sys() : current; };
apply();
system.addEventListener("change", apply);

/** Mỗi lần bấm đổi một nấc. Từ "theo máy" thì sang màu ngược lại trước, để lần bấm đầu luôn thấy thay đổi. */
export function ThemeButton({ className }: { className: string }) {
  const [t, setT] = useState(current);
  const next = () => {
    const other = sys() === "dark" ? "light" : "dark";
    current = t === "auto" ? other : t === other ? sys() : "auto";
    try { if (current === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, current); } catch { /* không nhớ được thì chỉ đổi lần này */ }
    apply();
    setT(current);
  };
  return (
    <button type="button" className={`${className} themebtn`} onClick={next} aria-label={`Nền ${LABEL[t]}, bấm để đổi`} title="Đổi nền: theo máy / sáng / tối">
      <Icon name="theme" size={16} /> <span>Nền {LABEL[t]}</span>
    </button>
  );
}

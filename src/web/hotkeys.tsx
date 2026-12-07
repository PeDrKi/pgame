import { useEffect, useRef } from "react";

/**
 * Phím tắt dùng chung. Quy ước để không đụng phím của trình duyệt/hệ thống:
 *  - Nhận diện theo vị trí phím (e.code) nên gõ tiếng Việt kiểu Telex/VNI hay bàn phím khác vẫn đúng.
 *  - Chữ cái và số trần (A-D, 1-4, /) chỉ dùng cho học sinh khi làm bài và không bao giờ chạy khi đang gõ trong ô nhập.
 *  - Giảng viên dùng Shift + chữ/số (trình duyệt không chiếm), Ctrl + Enter và Ctrl + S (trang được phép chặn).
 *  - Không dùng Ctrl + N/T/W/Tab/1-9 hay Ctrl + Shift + N/T/W: trình duyệt giữ riêng, trang web không chặn được.
 */
export type Handler = (e: KeyboardEvent) => boolean | void;

const LETTER = /^Key([A-Z])$/;
const DIGIT = /^(?:Digit|Numpad)(\d)$/;

/** Chuỗi tổ hợp phím chuẩn hóa, ví dụ "ctrl+enter", "shift+q", "a", "1", "space"; null nếu không phải phím ta quan tâm. */
export function comboOf(e: Pick<KeyboardEvent, "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): string | null {
  const c = e.code ?? "";
  let k: string;
  const l = LETTER.exec(c);
  const d = DIGIT.exec(c);
  if (l) k = l[1].toLowerCase();
  else if (d) k = d[1];
  else if (c === "Space") k = "space";
  else if (c === "Enter" || c === "NumpadEnter") k = "enter";
  else if (c === "Escape") k = "esc";
  else if (c === "Slash") k = "/";
  else return null;
  return (e.ctrlKey || e.metaKey ? "ctrl+" : "") + (e.altKey ? "alt+" : "") + (e.shiftKey ? "shift+" : "") + k;
}

const isTyping = (el: EventTarget | null) => {
  const t = el as HTMLElement | null;
  if (!t || !t.tagName) return false;
  if (t.tagName === "INPUT") return !/^(checkbox|radio|button|submit|reset|range)$/i.test((t as HTMLInputElement).type); // ô tích/nút radio không nhận chữ nên không chặn phím tắt
  return t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable;
};
/** Phím Space/Enter trần trên nút, liên kết, ô tóm tắt... đã có tác dụng riêng nên không cướp. */
const isActivatable = (el: EventTarget | null) => {
  const t = el as HTMLElement | null;
  return !!t && !!t.closest && !!t.closest("button, a[href], summary, [role=button], [role=menuitem], [role=radio]");
};

/**
 * Đăng ký phím tắt cho cả cửa sổ. `map` được đọc mới nhất ở mỗi lần bấm nên không cần lo closure cũ.
 * Bỏ qua: giữ phím (lặp), đang gõ tiếng Việt có dấu (IME), đang gõ trong ô nhập (trừ tổ hợp có Ctrl),
 * đang có hộp thoại mở (trừ Esc), và Space/Enter trần khi tiêu điểm đang ở một nút.
 * Hàm xử lý trả về false nghĩa là "không dùng phím này", khi đó trình duyệt làm việc mặc định.
 */
export function useHotkeys(map: Record<string, Handler>, enabled = true) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    if (!enabled) return;
    const on = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.isComposing || e.keyCode === 229) return;
      const combo = comboOf(e);
      if (!combo) return;
      const fn = ref.current[combo];
      if (!fn) return;
      if (isTyping(e.target) && !combo.startsWith("ctrl+")) return;
      if (combo !== "esc" && document.querySelector('[aria-modal="true"]')) return;
      if ((combo === "space" || combo === "enter") && isActivatable(e.target)) return;
      if (fn(e) !== false) e.preventDefault();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [enabled]);
}

/** Nhãn phím đẹp để hiện trong giao diện. */
export function Kbd({ children }: { children: string }) {
  return <kbd className="kbd">{children}</kbd>;
}

export interface HelpGroup { title: string; rows: [keys: string, what: string][] }

/** Phím tắt của học sinh: học sinh chỉ xem được nhóm này; giảng viên xem được tất cả. */
export const STUDENT_KEYS: HelpGroup[] = [{
  title: "Học sinh (khi làm bài)",
  rows: [
    ["A hoặc B hoặc C hoặc D", "Chọn đáp án theo vị trí đang hiện trên màn hình (không cần Shift)"],
    ["1 hoặc 2 hoặc 3 hoặc 4", "Chọn đáp án thứ 1–4 (không cần Shift)"],
    ["Enter hoặc Ctrl+Enter", "Gửi đáp án (câu nhiều đáp án); chế độ tự làm: sang câu tiếp"],
    ["Space hoặc N", "Chế độ tự làm: sang câu tiếp khi đã xem kết quả"],
    ["Shift+/", "Mở bảng phím tắt này"],
    ["Esc", "Đóng bảng"],
  ],
}];

/** Bảng liệt kê phím tắt (mở bằng Shift + /, Esc để đóng). */
export function HotkeyHelp({ groups, onClose, note = true }: { groups: HelpGroup[]; onClose: () => void; note?: boolean }) {
  useHotkeys({ esc: () => onClose() });
  return (
    <div className="qroverlay" role="dialog" aria-modal="true" aria-label="Phím tắt" onClick={onClose}>
      <div className="qrpanel hkpanel" onClick={(e) => e.stopPropagation()}>
        <h2>Phím tắt</h2>
        {groups.map((g) => (
          <section key={g.title}>
            <h3>{g.title}</h3>
            <dl className="hklist">
              {g.rows.map(([keys, what]) => (
                <div key={keys + what}>
                  <dt>{keys.split(" hoặc ").map((k, i) => <span key={k}>{i ? " hoặc " : ""}<Kbd>{k}</Kbd></span>)}</dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="muted small">Phím tắt không chạy khi đang gõ trong ô nhập, và chỉ dùng được trên máy tính có bàn phím.{note ? " Trình duyệt giữ riêng Ctrl+N/T/W, Ctrl+1…9 nên PGame không dùng." : ""}</p>
        <button className="btn primary" onClick={onClose}>Đóng (Esc)</button>
      </div>
    </div>
  );
}

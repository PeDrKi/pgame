import { who } from "../../../scripts/ident.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clickIn = (p, sel, t) => p.evaluate((sel, t) => { const x = [...document.querySelectorAll(sel)].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (x) x.click(); return !!x; }, sel, t);
export const goEditor = async (p) => { await clickIn(p, ".tnav button", "Kho bộ đề"); await sleep(600); await p.click(".phead .btn.primary"); await sleep(400); };
export const useSample = async (p) => { await goEditor(p); await clickIn(p, "button", "Dùng đề mẫu"); await sleep(300); await clickIn(p, "button", "Chỉ tạo phòng"); await sleep(500); };

/** Điền màn hình vào phòng của học sinh: họ tên + MSSV sinh từ biệt danh, biệt danh = nick (nên tên hiển thị giữ nguyên). Chưa bấm "Vào chơi". */
export const fillJoin = async (p, nick, opts = {}) => {
  const { name, sid } = who(nick);
  const set = async (sel, v) => { await p.focus(sel); await p.keyboard.down("Control"); await p.keyboard.press("KeyA"); await p.keyboard.up("Control"); await p.keyboard.press("Backspace"); if (v) await p.type(sel, v); };
  await p.waitForSelector("#j-name");
  await set("#j-name", opts.name ?? name);
  await set("#j-sid", opts.sid ?? sid);
  await set("#j-alias", opts.alias ?? nick);
};

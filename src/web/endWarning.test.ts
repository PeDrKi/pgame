import { describe, expect, it } from "vitest";
import type { Dash, DashRow } from "./Dashboard";
import { endLiveText, endSelfText } from "./endWarning";

const row = (name: string, completed: number, connected = true) => ({ id: name, nick: name, name, sid: "", completed, connected }) as DashRow;
const dash = (rows: DashRow[]): Dash => ({ total: 5, rows, perQ: [], finished: 0, count: rows.length, connected: rows.length });

describe("cảnh báo khi kết thúc buổi", () => {
  it("tự làm: chỉ nêu người còn câu chưa làm, kèm tiến độ và mất kết nối", () => {
    const t = endSelfText(dash([row("An", 5), row("Bình", 2), row("Chi", 0, false)]));
    expect(t).toContain("Còn 2/3 học sinh chưa làm xong");
    expect(t).toContain("Bình: xong 2/5 câu\n");
    expect(t).toContain("Chi: xong 0/5 câu, mất kết nối");
    expect(t).not.toContain("An:");
  });
  it("tự làm: mọi người đã xong thì không cảnh báo", () => {
    expect(endSelfText(dash([row("An", 5)]))).not.toContain("⚠");
  });
  it("lớp đông: chỉ liệt kê 5 tên", () => {
    expect(endSelfText(dash(Array.from({ length: 8 }, (_, i) => row(`HS${i}`, 1))))).toContain("và 3 người khác");
  });
  it("cả lớp cùng làm", () => {
    expect(endLiveText([])).toBe("Kết thúc lượt chơi?");
    expect(endLiveText([{ nick: "An", name: "An", sid: "SV1" }])).toContain("• An (SV1)");
  });
});

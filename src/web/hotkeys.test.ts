import { describe, expect, it } from "vitest";
import { comboOf } from "./hotkeys";

const ev = (code: string, m: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({ code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...m });

describe("comboOf", () => {
  it("chữ và số theo vị trí phím, không phụ thuộc kiểu gõ", () => {
    expect(comboOf(ev("KeyA"))).toBe("a");
    expect(comboOf(ev("Digit3"))).toBe("3");
    expect(comboOf(ev("Numpad2"))).toBe("2");
  });
  it("tổ hợp Shift / Ctrl", () => {
    expect(comboOf(ev("KeyQ", { shiftKey: true }))).toBe("shift+q");
    expect(comboOf(ev("Enter", { ctrlKey: true }))).toBe("ctrl+enter");
    expect(comboOf(ev("KeyS", { metaKey: true }))).toBe("ctrl+s"); // Cmd trên Mac coi như Ctrl
    expect(comboOf(ev("Slash", { shiftKey: true }))).toBe("shift+/");
    expect(comboOf(ev("Digit1", { shiftKey: true }))).toBe("shift+1");
  });
  it("phím đặc biệt và phím không quan tâm", () => {
    expect(comboOf(ev("Space"))).toBe("space");
    expect(comboOf(ev("NumpadEnter"))).toBe("enter");
    expect(comboOf(ev("Escape"))).toBe("esc");
    expect(comboOf(ev("F5"))).toBeNull();
    expect(comboOf(ev("Tab"))).toBeNull();
    expect(comboOf(ev(""))).toBeNull();
  });
  it("Alt được ghi nhận để không bị nhầm với phím trần", () => {
    expect(comboOf(ev("KeyA", { altKey: true }))).toBe("alt+a");
  });
});

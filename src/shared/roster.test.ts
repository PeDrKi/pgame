import { describe, expect, it } from "vitest";
import { absentStudents, matchRoster, nameCompareKey, parseRoster, rosterToMap } from "./roster";

describe("parseRoster", () => {
  it("dán từ Excel (Tab) có tiêu đề MSSV / Họ tên", () => {
    const r = parseRoster("MSSV\tHọ và tên\n21001234\tNguyễn Văn An\n21001235\tTrần Thị Bình\n");
    expect(r.error).toBeUndefined();
    expect(r.students).toEqual([{ sid: "21001234", name: "Nguyễn Văn An" }, { sid: "21001235", name: "Trần Thị Bình" }]);
  });
  it("CSV có STT, Họ đệm, Tên tách riêng", () => {
    const r = parseRoster("STT,MSSV,Họ đệm,Tên,Lớp\n1,DH2101,Nguyễn Văn,An,DHKT15\n2,DH2102,Trần Thị,Bình,DHKT15");
    expect(r.students).toEqual([{ sid: "DH2101", name: "Nguyễn Văn An" }, { sid: "DH2102", name: "Trần Thị Bình" }]);
  });
  it("không có tiêu đề, thứ tự cột tùy ý, ô trong ngoặc kép", () => {
    const r = parseRoster('"Lê Văn C", 21009999\n1;21008888;Phạm Thị D');
    expect(r.students.map((s) => s.sid).sort()).toEqual(["21008888", "21009999"]);
    expect(r.students.find((s) => s.sid === "21008888")!.name).toBe("Phạm Thị D");
  });
  it("MSSV chữ thường được viết hoa; MSSV trùng giữ dòng đầu và cảnh báo", () => {
    const r = parseRoster("MSSV,Họ tên\ndh01a,An Nguyễn\nDH01A,Bình Trần\n");
    expect(r.students).toEqual([{ sid: "DH01A", name: "An Nguyễn" }]);
    expect(r.warnings.join(" ")).toMatch(/trùng/);
  });
  it("dòng hỏng bị bỏ qua có cảnh báo; không còn dòng nào thì báo lỗi", () => {
    const r = parseRoster("MSSV,Họ tên\n21001234,Nguyễn Văn An\nabc,\n,Không MSSV\n");
    expect(r.students).toHaveLength(1);
    expect(r.warnings.join(" ")).toMatch(/Bỏ qua 2 dòng/);
    expect(parseRoster("chẳng có gì").error).toMatch(/Không đọc được/);
    expect(parseRoster("   \n").error).toBeTruthy();
  });
  it("quá 500 người thì lỗi", () => {
    const big = Array.from({ length: 501 }, (_, i) => `${1000 + i}\tSinh Viên ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`).join("\n");
    expect(parseRoster(big).error).toMatch(/quá dài/);
  });
  it("BOM ở đầu file CSV", () => {
    expect(parseRoster("﻿MSSV,Họ tên\n20001,An Bình").students).toHaveLength(1);
  });
});

describe("matchRoster", () => {
  const map = rosterToMap([{ sid: "21001234", name: "Nguyễn Văn An" }]);
  it("khớp không phân biệt hoa thường, dấu, khoảng trắng và thứ tự từ", () => {
    expect(matchRoster(map, "21001234", "nguyen van an")).toBe("Nguyễn Văn An");
    expect(matchRoster(map, "21001234", "  NGUYỄN   VĂN AN ")).toBe("Nguyễn Văn An");
    expect(matchRoster(map, "21001234", "An Nguyễn Văn")).toBe("Nguyễn Văn An");
  });
  it("sai họ tên hoặc MSSV không có thì null", () => {
    expect(matchRoster(map, "21001234", "Nguyễn Văn Bình")).toBeNull();
    expect(matchRoster(map, "21009999", "Nguyễn Văn An")).toBeNull();
  });
  it("khóa so sánh bỏ qua đ/Đ", () => {
    expect(nameCompareKey("Đỗ Đức")).toBe(nameCompareKey("do duc"));
  });
});

describe("absentStudents", () => {
  it("liệt kê sinh viên chưa chơi theo thứ tự danh sách", () => {
    const roster = [{ sid: "A1001", name: "A" }, { sid: "B1002", name: "B" }, { sid: "C1003", name: "C" }];
    expect(absentStudents(roster, ["b1002"]).map((r) => r.sid)).toEqual(["A1001", "C1003"]);
    expect(absentStudents(roster, [])).toHaveLength(3);
  });
});

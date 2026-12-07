import { describe, expect, it } from "vitest";
import { cleanAlias, cleanName, cleanSid, displayName } from "./identity";

describe("cleanName", () => {
  it("nhận họ tên tiếng Việt, gộp khoảng trắng, chuẩn hóa dấu", () => {
    expect(cleanName("  Nguyễn   Thị  Thanh Huyền ")).toBe("Nguyễn Thị Thanh Huyền");
    expect(cleanName("Nguyễn Van A")).toBe("Nguyễn Van A");
    expect(cleanName("O'Brien-Smith Jr.")).toBe("O'Brien-Smith Jr.");
  });
  it("từ chối: quá ngắn, quá dài, có số hoặc ký tự lạ, không phải chuỗi", () => {
    expect(cleanName("A")).toBeNull();
    expect(cleanName("")).toBeNull();
    expect(cleanName("A".repeat(61))).toBeNull();
    expect(cleanName("Nguyen Van A2")).toBeNull();
    expect(cleanName("<b>An</b>")).toBeNull();
    expect(cleanName("-An")).toBeNull();
    expect(cleanName(42)).toBeNull();
    expect(cleanName(undefined)).toBeNull();
  });
});

describe("cleanSid", () => {
  it("viết hoa, bỏ khoảng trắng", () => {
    expect(cleanSid(" 2021 6012 34 ")).toBe("2021601234");
    expect(cleanSid("dhti15a1")).toBe("DHTI15A1");
  });
  it("từ chối: ngắn, dài, ký tự đặc biệt, không phải chuỗi", () => {
    expect(cleanSid("123")).toBeNull();
    expect(cleanSid("1".repeat(21))).toBeNull();
    expect(cleanSid("2021-01")).toBeNull();
    expect(cleanSid("MÃ123")).toBeNull();
    expect(cleanSid(null)).toBeNull();
  });
});

describe("cleanAlias", () => {
  it("không bắt buộc", () => {
    expect(cleanAlias(undefined)).toBe("");
    expect(cleanAlias("")).toBe("");
    expect(cleanAlias("   ")).toBe("");
    expect(cleanAlias(" Sói  Già ")).toBe("Sói Già");
  });
  it("quá dài hoặc sai kiểu thì null", () => {
    expect(cleanAlias("x".repeat(21))).toBeNull();
    expect(cleanAlias(5)).toBeNull();
  });
});

describe("displayName", () => {
  it("ưu tiên biệt danh", () => {
    expect(displayName("Lê Văn An", "")).toBe("Lê Văn An");
    expect(displayName("Lê Văn An", "Sói")).toBe("Sói");
  });
});

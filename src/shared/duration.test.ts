import { expect, test } from "vitest";
import { fmtDuration } from "./duration";

test("fmtDuration", () => {
  expect(fmtDuration(42_540)).toBe("42,5 giây");
  expect(fmtDuration(59_960)).toBe("1 phút 0 giây");
  expect(fmtDuration(185_000)).toBe("3 phút 5 giây");
});

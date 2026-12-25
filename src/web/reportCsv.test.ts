import { expect, test } from "vitest";
import { reportToCsv } from "./Reports";

test("CSV báo cáo: chữ do học sinh nhập không thành công thức Excel", () => {
  const player = { rank: 1, name: "An", studentId: "SV1", nickname: "=1+1", score: -5, timeSec: 1, correctCount: 0, bestStreak: 0, answers: [{ r: ["@x"], c: 0, ms: 1, p: 0 }] };
  const row = reportToCsv({ players: [player], questions: [{ position: 0 }] } as unknown as Parameters<typeof reportToCsv>[0]).split("\r\n")[1];
  expect(row).toContain("SV1,'=1+1,-5,"); // số âm giữ nguyên là số
  expect(row).toContain("'@X (sai");
});

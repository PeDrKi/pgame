// Danh sách lớp (MSSV + họ tên): đọc từ văn bản dán/CSV, đối chiếu khi học sinh vào phòng. Hàm thuần dùng chung cho máy chủ và giao diện.
import { cleanName, cleanSid } from "./identity";
import { fold } from "./text";

export const ROSTER_MAX_STUDENTS = 500;
export const ROSTER_MAX_PER_OWNER = 20;
export const ROSTER_NAME_MAX = 60;

export interface RosterStudent { sid: string; name: string }
export interface RosterParse { students: RosterStudent[]; warnings: string[]; error?: string }

const HEAD_SID = /^(mssv|msv|masv|ma\s*sv|ma\s*sinh\s*vien|ma\s*so\s*sinh\s*vien|student\s*id|studentid|id)$/;
const HEAD_NAME = /^(ho\s*(va)?\s*ten|ten\s*sinh\s*vien|ho\s*ten\s*sinh\s*vien|sinh\s*vien|full\s*name|name|ho\s*ten)$/;
const HEAD_LAST = /^(ten)$/; // cột "Tên" riêng
const HEAD_FIRST = /^(ho|ho\s*dem|ho\s*lot|ho\s*va\s*ten\s*dem|ho\s*&\s*dem)$/; // cột "Họ" / "Họ đệm"

const norm = (s: string) => fold(s).replace(/[._:]+/g, " ").replace(/\s+/g, " ").trim();

function splitLine(line: string): string[] {
  const d = line.includes("\t") ? "\t" : line.includes(";") && !line.includes(",") ? ";" : line.includes(",") ? "," : null;
  if (!d) return [line.trim()];
  // tách CSV có ngoặc kép
  const out: string[] = []; let cur = ""; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === d) { out.push(cur.trim()); cur = ""; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** Có đúng dạng MSSV (4–20 chữ/số, có ít nhất một chữ số) không? */
const looksSid = (c: string) => /\d/.test(c) && cleanSid(c) !== null;

/**
 * Đọc danh sách lớp từ văn bản (dán từ Excel/Word hoặc nội dung CSV). Dòng đầu có thể là tiêu đề
 * (MSSV, Họ tên, hoặc "Họ đệm" + "Tên" tách riêng). Không có tiêu đề thì mỗi dòng lấy ô trông như MSSV và ô chữ đầu tiên làm họ tên.
 * MSSV trùng thì giữ dòng đầu và cảnh báo. Quá ROSTER_MAX_STUDENTS dòng thì báo lỗi.
 */
export function parseRoster(raw: string): RosterParse {
  const lines = raw.replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const warnings: string[] = [];
  if (!lines.length) return { students: [], warnings, error: "Chưa có nội dung." };
  const rows = lines.map(splitLine);

  // tiêu đề?
  let sidCol = -1, nameCol = -1, firstCol = -1, lastCol = -1, start = 0;
  const head = rows[0].map(norm);
  const hs = head.findIndex((h) => HEAD_SID.test(h));
  if (hs >= 0 || head.some((h) => HEAD_NAME.test(h) || HEAD_LAST.test(h)) && !rows[0].some(looksSid)) {
    sidCol = hs;
    nameCol = head.findIndex((h) => HEAD_NAME.test(h));
    lastCol = head.findIndex((h) => HEAD_LAST.test(h));
    firstCol = head.findIndex((h) => HEAD_FIRST.test(h));
    start = 1;
  }

  const students: RosterStudent[] = [];
  const seen = new Set<string>();
  const bad: number[] = [];
  for (let i = start; i < rows.length; i++) {
    const cells = rows[i];
    let sidRaw: string | undefined, nameRaw: string | undefined;
    if (start === 1 && sidCol >= 0) {
      sidRaw = cells[sidCol];
      if (nameCol >= 0) nameRaw = cells[nameCol];
      else if (lastCol >= 0) nameRaw = [firstCol >= 0 ? cells[firstCol] : "", cells[lastCol]].filter(Boolean).join(" ");
    }
    if (sidRaw === undefined || nameRaw === undefined) {
      // không có (đủ) tiêu đề: đoán theo nội dung ô
      sidRaw = cells.find(looksSid);
      nameRaw = cells.find((c) => c !== sidRaw && !/\d/.test(c) && cleanName(c) !== null);
    }
    const sid = cleanSid(sidRaw), name = cleanName(nameRaw);
    if (!sid || !name || !/\d/.test(sid)) { bad.push(i + 1); continue; }
    if (seen.has(sid)) { warnings.push(`MSSV ${sid} bị trùng (dòng ${i + 1}), giữ dòng đầu.`); continue; }
    seen.add(sid);
    students.push({ sid, name });
  }
  if (bad.length) warnings.push(`Bỏ qua ${bad.length} dòng không đọc được (dòng ${bad.slice(0, 8).join(", ")}${bad.length > 8 ? "…" : ""}): cần có MSSV (4–20 chữ/số) và họ tên.`);
  if (students.length > ROSTER_MAX_STUDENTS) return { students: [], warnings, error: `Danh sách quá dài (${students.length} người, tối đa ${ROSTER_MAX_STUDENTS}).` };
  if (!students.length) return { students, warnings, error: "Không đọc được sinh viên nào. Mỗi dòng cần MSSV và họ tên (cách nhau bằng Tab, dấu phẩy hoặc chấm phẩy)." };
  return { students, warnings };
}

/** Khóa so sánh họ tên: không dấu, không phân biệt hoa thường, bỏ qua thứ tự các từ ("An Nguyễn Văn" = "Nguyễn Văn An"). */
export const nameCompareKey = (name: string): string => fold(name).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");

/** Đối chiếu một học sinh với danh sách lớp: trả họ tên chuẩn trong danh sách nếu MSSV có và họ tên khớp, không thì null. */
export function matchRoster(map: ReadonlyMap<string, string>, sid: string, name: string): string | null {
  const canon = map.get(sid);
  if (canon === undefined) return null;
  return nameCompareKey(canon) === nameCompareKey(name) ? canon : null;
}

/** Sinh viên có trong danh sách nhưng chưa chơi buổi này (so MSSV), giữ thứ tự danh sách. */
export function absentStudents(roster: readonly RosterStudent[], playedSids: Iterable<string>): RosterStudent[] {
  const played = new Set([...playedSids].map((s) => s.toUpperCase()));
  return roster.filter((r) => !played.has(r.sid));
}

export const rosterToMap = (list: readonly RosterStudent[]): Map<string, string> => new Map(list.map((r) => [r.sid, r.name]));

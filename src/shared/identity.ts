/** Họ tên thật, mã sinh viên (MSSV) và biệt danh (tùy chọn) của người chơi. Dùng chung cho máy chủ và giao diện để hai bên kiểm tra giống nhau. */

export const NAME_MIN = 2;
export const NAME_MAX = 60;
export const SID_MIN = 4;
export const SID_MAX = 20;
export const ALIAS_MAX = 20;

const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u;
const SID_RE = /^[A-Z0-9]+$/;

/** Họ tên: gộp khoảng trắng, chuẩn hóa NFC (dấu tiếng Việt gõ kiểu nào cũng như nhau). Sai thì trả null. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.normalize("NFC").trim().replace(/\s+/g, " ");
  if (v.length < NAME_MIN || v.length > NAME_MAX || !NAME_RE.test(v)) return null;
  return v;
}

/** MSSV: bỏ khoảng trắng, viết hoa, chỉ chữ và số, 4-20 ký tự. Sai thì trả null. */
export function cleanSid(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.normalize("NFC").replace(/\s+/g, "").toUpperCase();
  if (v.length < SID_MIN || v.length > SID_MAX || !SID_RE.test(v)) return null;
  return v;
}

/** Biệt danh (không bắt buộc): "" là hợp lệ (không dùng). Quá dài hoặc không phải chuỗi thì trả null. */
export function cleanAlias(raw: unknown): string | null {
  if (raw === undefined || raw === null) return "";
  if (typeof raw !== "string") return null;
  const v = raw.normalize("NFC").trim().replace(/\s+/g, " ");
  if (v.length > ALIAS_MAX) return null;
  return v;
}

/** Tên hiển thị công khai (bảng xếp hạng, phòng chờ): biệt danh nếu có, không thì họ tên. */
export const displayName = (name: string, alias: string): string => alias || name;

/** Khóa so sánh trùng tên hiển thị (không phân biệt hoa thường). Không bỏ dấu vì "An" và "Ân" là hai người khác nhau. */
export const nameKey = (s: string): string => s.toLowerCase();

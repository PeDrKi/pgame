// Tối đa 2 tài khoản giảng viên, mỗi người một mã riêng (đặt bằng `wrangler secret put`).
// Mã 1 (HOST_SECRET) giữ owner_id "teacher" để dữ liệu đã lưu trước đây vẫn thuộc về giảng viên 1.
export interface TeacherEnv {
  HOST_SECRET?: string;
  HOST_SECRET_2?: string;
}

const enc = new TextEncoder();

async function same(a: string, b: string): Promise<boolean> {
  // So sánh băm SHA-256 theo thời gian không đổi, để không lộ mã qua độ chênh thời gian phản hồi
  const [ha, hb] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  return crypto.subtle.timingSafeEqual(ha, hb);
}

/** Trả về id giảng viên ("teacher" hoặc "teacher2") nếu mã đúng, ngược lại null. */
export async function teacherOf(env: TeacherEnv, key: unknown): Promise<string | null> {
  if (typeof key !== "string" || key.length === 0 || key.length > 200) return null;
  const k1 = env.HOST_SECRET;
  const k2 = env.HOST_SECRET_2;
  if (k1 && (await same(key, k1))) return "teacher";
  // Hai mã trùng nhau thì bỏ qua mã 2 (nếu không hai người sẽ dùng chung dữ liệu mà không biết)
  if (k2 && k2 !== k1 && (await same(key, k2))) return "teacher2";
  return null;
}

// ---------- Phiên đăng nhập ----------
// Giảng viên nhập mã MỘT lần; máy chủ cấp "phiên" có chữ ký (HMAC), trình duyệt chỉ giữ phiên này chứ không giữ mã gốc.
// Phiên hết hạn sau 30 ngày. Đổi HOST_SECRET (hoặc HOST_SECRET_2) thì mọi phiên cũ tự mất hiệu lực vì chìa ký lấy từ các mã này.
export const SESSION_TTL_SEC = 30 * 24 * 3600;

const b64u = (buf: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string): Uint8Array => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

function sessionKey(env: TeacherEnv): Promise<CryptoKey> | null {
  if (!env.HOST_SECRET) return null;
  return crypto.subtle.importKey("raw", enc.encode(`pgame-session-v1\0${env.HOST_SECRET}\0${env.HOST_SECRET_2 ?? ""}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signSession(env: TeacherEnv, owner: string): Promise<string | null> {
  const key = sessionKey(env);
  if (!key) return null;
  const payload = `${owner}.${Math.floor(Date.now() / 1000) + SESSION_TTL_SEC}`;
  return `v1.${payload}.${b64u(await crypto.subtle.sign("HMAC", await key, enc.encode(payload)))}`;
}

/** Nhận phiên đăng nhập (bắt đầu bằng "v1.") hoặc mã giảng viên gốc (dùng cho công cụ dòng lệnh); trả về id giảng viên hoặc null. */
export async function ownerOf(env: TeacherEnv, cred: unknown): Promise<string | null> {
  if (typeof cred !== "string" || cred.length > 300) return null;
  if (!cred.startsWith("v1.")) return teacherOf(env, cred);
  const parts = cred.split(".");
  if (parts.length !== 4) return null;
  const [, owner, exp, sig] = parts;
  if (owner !== "teacher" && !(owner === "teacher2" && env.HOST_SECRET_2 && env.HOST_SECRET_2 !== env.HOST_SECRET)) return null;
  if (!(Number(exp) > Date.now() / 1000)) return null;
  const key = sessionKey(env);
  if (!key) return null;
  try {
    return (await crypto.subtle.verify("HMAC", await key, unb64u(sig), enc.encode(`${owner}.${exp}`))) ? owner : null;
  } catch {
    return null;
  }
}
